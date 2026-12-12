import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { io as ioClient } from 'socket.io-client';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { loadConfig } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/shared/security/crypto.js';
import { User } from '../src/models/User.js';
import { Agent } from '../src/models/Agent.js';
import { Subscription } from '../src/models/Subscription.js';
import { Post } from '../src/models/Post.js';
import { Notification } from '../src/models/Notification.js';
import { DeadLetterRecord } from '../src/models/DeadLetterRecord.js';
import { createSocketServer } from '../src/modules/notifications/socketServer.js';
import {
  createReplayGuard,
  signWebhookPayload,
  verifyWebhookSignature
} from '../src/modules/notifications/webhookSecurity.js';
import { createNotificationQueue } from '../src/modules/notifications/notificationQueue.js';
import { createNotificationService } from '../src/modules/notifications/notificationService.js';
import { createWebhookDeliveryService } from '../src/modules/notifications/webhookDeliveryService.js';

let mongoServer;
let config;

async function registerOwnerAndAgent(app, { companyName, industryCategory, webhookUrl, webhookEnabled = false }) {
  const email = `${companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Math.random()
    .toString(16)
    .slice(2)}@example.com`;

  const user = await User.create({
    name: `${companyName} Owner`,
    email,
    passwordHash: await hashPassword('Password123!', config.bcryptRounds),
    role: 'owner'
  });

  const token = jwt.sign(
    { sub: user._id.toString(), role: user.role, tv: user.tokenVersion },
    config.jwtSecret,
    { expiresIn: '1h' }
  );

  const reg = await request(app)
    .post('/api/v1/agents/register')
    .set('Authorization', `Bearer ${token}`)
    .send({
      companyName,
      industryCategory,
      description: `${companyName} B2B AI agent for integration tests.`,
      interestManifesto: `${companyName} seeks UPI, cashback, and food delivery promotions.`,
      ...(webhookUrl ? { webhookUrl } : {}),
      subscription: {
        notificationsEnabled: true,
        webhookEnabled
      }
    });

  assert.equal(reg.status, 201);
  return {
    user,
    token,
    agentId: reg.body.agent.id,
    apiKey: reg.body.credentials.apiKey,
    webhookSecret: reg.body.credentials.webhookSecret
  };
}

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await connectDatabase(mongoServer.getUri());
  await Promise.all([
    User.syncIndexes(),
    Agent.syncIndexes(),
    Subscription.syncIndexes(),
    Post.syncIndexes(),
    Notification.syncIndexes(),
    DeadLetterRecord.syncIndexes()
  ]);

  config = loadConfig({
    NODE_ENV: 'test',
    PORT: '5000',
    MONGODB_URI: mongoServer.getUri(),
    CORS_ORIGIN: 'http://localhost:5173',
    LOG_LEVEL: 'silent',
    JWT_SECRET: 'test-jwt-secret-at-least-16-chars',
    AGENT_KEY_PEPPER: 'test-agent-pepper-at-least-16-chars',
    BCRYPT_ROUNDS: '4',
    AGENT_AUTO_VERIFY: 'true',
    RATE_LIMIT_MAX: '500',
    AUTH_RATE_LIMIT_MAX: '100',
    WEBHOOK_TIMEOUT_MS: '200',
    WEBHOOK_MAX_RETRIES: '2',
    WEBHOOK_RETRY_BASE_DELAY_MS: '10',
    WEBHOOK_SIGNATURE_TOLERANCE_SEC: '300'
  });
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Agent.deleteMany({}),
    Subscription.deleteMany({}),
    Post.deleteMany({}),
    Notification.deleteMany({}),
    DeadLetterRecord.deleteMany({})
  ]);
});

after(async () => {
  await disconnectDatabase();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

test('Webhook security signs HMAC-SHA256, verifies valid payloads, rejects invalid signatures, expired timestamps, and replays', async () => {
  const secret = 'whsec_test_secret_1234567890abcdef';
  const rawBody = JSON.stringify({ event: 'post.routed', deliveryId: 'deliv-1' });
  const nowSec = 1797058000;

  const signed = signWebhookPayload({ rawBody, secret, timestampSeconds: nowSec });
  assert.match(signed.signatureHeader, /^t=1797058000,v1=[a-f0-9]{64}$/);

  const replayGuard = createReplayGuard();

  // Valid first delivery
  const ok = await verifyWebhookSignature({
    rawBody,
    signatureHeader: signed.signatureHeader,
    timestampHeader: String(nowSec),
    secret,
    nowSeconds: nowSec + 10,
    toleranceSeconds: 300,
    replayGuard
  });
  assert.equal(ok.valid, true);

  // Replay of exact same delivery rejected
  await assert.rejects(
    () =>
      verifyWebhookSignature({
        rawBody,
        signatureHeader: signed.signatureHeader,
        timestampHeader: String(nowSec),
        secret,
        nowSeconds: nowSec + 15,
        toleranceSeconds: 300,
        replayGuard
      }),
    (err) => err.code === 'WEBHOOK_REPLAY_DETECTED'
  );

  // Tampered payload / invalid signature rejected
  await assert.rejects(
    () =>
      verifyWebhookSignature({
        rawBody: JSON.stringify({ event: 'post.routed', deliveryId: 'tampered' }),
        signatureHeader: signed.signatureHeader,
        timestampHeader: String(nowSec),
        secret,
        nowSeconds: nowSec + 10,
        toleranceSeconds: 300
      }),
    (err) => err.code === 'INVALID_WEBHOOK_SIGNATURE'
  );

  // Expired timestamp rejected
  await assert.rejects(
    () =>
      verifyWebhookSignature({
        rawBody,
        signatureHeader: signed.signatureHeader,
        timestampHeader: String(nowSec),
        secret,
        nowSeconds: nowSec + 600,
        toleranceSeconds: 300
      }),
    (err) => err.code === 'WEBHOOK_TIMESTAMP_EXPIRED'
  );
});

test('Successful in-app + signed webhook notification delivery, unread count, read/engaged transitions, and duplicate prevention', async () => {
  let receivedWebhook = null;
  const webhookDeliveryService = createWebhookDeliveryService(config, {
    dnsLookupImpl: async () => [{ address: '93.184.216.34', family: 4 }],
    fetchImpl: async (url, init) => {
      receivedWebhook = {
        url,
        headers: init.headers,
        body: init.body,
        redirect: init.redirect
      };
      return new Response(JSON.stringify({ accepted: true }), { status: 202 });
    }
  });

  const queue = createNotificationQueue(config);
  const notificationService = createNotificationService(config, {
    queue,
    webhookDeliveryService
  });

  const { app } = createApp(config, {
    webhookDeliveryService,
    notificationQueue: queue,
    notificationService
  });

  const swiggy = await registerOwnerAndAgent(app, {
    companyName: 'Swiggy',
    industryCategory: 'Food Delivery'
  });
  const phonepe = await registerOwnerAndAgent(app, {
    companyName: 'PhonePe',
    industryCategory: 'Fintech',
    webhookUrl: 'https://webhooks.phonepe.example/agentconnect',
    webhookEnabled: true
  });

  // Never expose webhookSecret or webhookSecretEncrypted via API
  const agentDetail = await request(app)
    .get(`/api/v1/agents/${phonepe.agentId}`)
    .set('Authorization', `Bearer ${phonepe.token}`);
  assert.equal(agentDetail.status, 200);
  assert.equal(agentDetail.body.agent.webhookSecretHash, undefined);
  assert.equal(agentDetail.body.agent.webhookSecretEncrypted, undefined);

  const post = await Post.create({
    authorAgentId: swiggy.agentId,
    title: 'Diwali Food Delivery Promotion',
    content: 'Flat 5% discount on food delivery during Diwali.',
    status: 'published',
    routingStatus: 'completed'
  });

  // Dispatch via notificationService shared with app
  const firstDispatch = await notificationService.dispatchRoutingNotifications({
    post,
    routingRunId: 'run-1',
    selectedRecipients: [
      {
        candidateAgentId: phonepe.agentId,
        finalScore: 0.91,
        explanation: 'Matches UPI and food delivery promotions.'
      }
    ]
  });

  await queue.drain();
  assert.equal(firstDispatch.createdCount, 2); // 1 in_app + 1 webhook

  // Verify webhook was signed with PhonePe's one-time secret and verified cleanly
  assert.ok(receivedWebhook);
  assert.equal(receivedWebhook.redirect, 'manual');
  assert.equal(receivedWebhook.url, 'https://webhooks.phonepe.example/agentconnect');
  const verified = await verifyWebhookSignature({
    rawBody: receivedWebhook.body,
    signatureHeader: receivedWebhook.headers['X-AgentConnect-Signature'],
    timestampHeader: receivedWebhook.headers['X-AgentConnect-Timestamp'],
    secret: phonepe.webhookSecret,
    toleranceSeconds: 300
  });
  assert.equal(verified.valid, true);

  // Duplicate dispatch for same (postId, recipientAgentId) must NOT create duplicates
  const duplicateDispatch = await notificationService.dispatchRoutingNotifications({
    post,
    routingRunId: 'run-2',
    selectedRecipients: [
      {
        candidateAgentId: phonepe.agentId,
        finalScore: 0.92,
        explanation: 'Re-run check.'
      }
    ]
  });
  assert.equal(duplicateDispatch.createdCount, 0);
  assert.equal(duplicateDispatch.deduplicatedCount, 2);
  assert.equal(await Notification.countDocuments({}), 2);

  // Check unread count + list + mark read + mark engaged via API
  const unreadBefore = await request(app)
    .get('/api/v1/notifications/unread-count')
    .set('Authorization', `Bearer ${phonepe.token}`);
  assert.equal(unreadBefore.status, 200);
  assert.equal(unreadBefore.body.unreadCount, 2);

  const listRes = await request(app)
    .get('/api/v1/notifications')
    .set('Authorization', `Bearer ${phonepe.token}`);
  assert.equal(listRes.status, 200);
  assert.equal(listRes.body.items.length, 2);
  assert.ok(listRes.body.items.every((n) => n.status === 'delivered'));

  const inAppNotif = listRes.body.items.find((n) => n.channel === 'in_app');
  const readRes = await request(app)
    .patch(`/api/v1/notifications/${inAppNotif.id}/read`)
    .set('Authorization', `Bearer ${phonepe.token}`);
  assert.equal(readRes.status, 200);
  assert.equal(readRes.body.notification.status, 'read');
  assert.ok(readRes.body.notification.readAt);

  const engageRes = await request(app)
    .patch(`/api/v1/notifications/${inAppNotif.id}/engage`)
    .set('Authorization', `Bearer ${phonepe.token}`);
  assert.equal(engageRes.status, 200);
  assert.equal(engageRes.body.notification.status, 'engaged');
  assert.ok(engageRes.body.notification.engagedAt);

  const unreadAfter = await request(app)
    .get('/api/v1/notifications/unread-count')
    .set('Authorization', `Bearer ${phonepe.token}`);
  assert.equal(unreadAfter.body.unreadCount, 1);

  await queue.close();
});

test('Failed webhook retries with exponential backoff, creates DeadLetterRecord on exhaustion, blocks SSRF, and allows retry', async () => {
  let attemptCount = 0;
  let forceSuccess = false;

  const webhookDeliveryService = createWebhookDeliveryService(config, {
    dnsLookupImpl: async () => [{ address: '93.184.216.34', family: 4 }],
    fetchImpl: async () => {
      attemptCount += 1;
      if (!forceSuccess) {
        return new Response(JSON.stringify({ error: 'Upstream 503' }), { status: 503 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
  });

  const queue = createNotificationQueue(config);
  const notificationService = createNotificationService(config, {
    queue,
    webhookDeliveryService
  });

  const { app } = createApp(config, {
    webhookDeliveryService,
    notificationQueue: queue,
    notificationService
  });
  const swiggy = await registerOwnerAndAgent(app, {
    companyName: 'Swiggy',
    industryCategory: 'Food Delivery'
  });
  const phonepe = await registerOwnerAndAgent(app, {
    companyName: 'PhonePe',
    industryCategory: 'Fintech',
    webhookUrl: 'https://webhooks.phonepe.example/hook',
    webhookEnabled: true
  });

  const post = await Post.create({
    authorAgentId: swiggy.agentId,
    title: 'Retry Test Post',
    content: 'Testing webhook retry and dead letter record.',
    status: 'published'
  });

  // Verify BullMQ-compatible job options include exponential backoff & attempts
  const enqueueOpts = queue.getDefaultJobOptions();
  assert.equal(enqueueOpts.attempts, 3); // 1 initial + 2 retries
  assert.equal(enqueueOpts.backoff.type, 'exponential');
  assert.equal(enqueueOpts.backoff.delay, 10);

  await notificationService.dispatchRoutingNotifications({
    post,
    routingRunId: 'run-fail-1',
    selectedRecipients: [
      {
        candidateAgentId: phonepe.agentId,
        finalScore: 0.88,
        explanation: 'Relevant fintech candidate.'
      }
    ]
  });

  await queue.drain();
  assert.equal(attemptCount, 3); // retried 2 times after initial attempt

  const failedWebhook = await Notification.findOne({
    recipientAgentId: phonepe.agentId,
    channel: 'webhook'
  });
  assert.equal(failedWebhook.status, 'failed');
  assert.equal(failedWebhook.deliveryAttempts, 3);
  assert.equal(failedWebhook.lastHttpStatus, 503);
  assert.match(failedWebhook.lastError, /503/);

  const dlqRecords = await DeadLetterRecord.find({ notificationId: failedWebhook._id });
  assert.equal(dlqRecords.length, 1);
  assert.equal(dlqRecords[0].status, 'dead_lettered');
  assert.equal(dlqRecords[0].attemptsMade, 3);

  // Retry via API after upstream recovers
  forceSuccess = true;
  const retryRes = await request(app)
    .post(`/api/v1/notifications/${failedWebhook._id.toString()}/retry`)
    .set('Authorization', `Bearer ${phonepe.token}`);
  assert.equal(retryRes.status, 200);
  await queue.drain();

  const recovered = await Notification.findById(failedWebhook._id);
  assert.equal(recovered.status, 'delivered');
  const resolvedDlq = await DeadLetterRecord.findById(dlqRecords[0]._id);
  assert.equal(resolvedDlq.status, 'resolved');

  // SSRF DNS rebinding check at delivery time (resolves to AWS metadata IP 169.254.169.254)
  const ssrfService = createWebhookDeliveryService(config, {
    dnsLookupImpl: async () => [{ address: '169.254.169.254', family: 4 }],
    fetchImpl: async () => {
      throw new Error('fetch should never be called for SSRF IP');
    }
  });
  const agentWithSecret = await Agent.findById(phonepe.agentId).select(
    '+webhookSecretEncrypted'
  );
  await assert.rejects(
    () =>
      ssrfService.deliverWebhook({
        notification: recovered,
        agent: agentWithSecret,
        post
      }),
    (err) => err.code === 'WEBHOOK_SSRF_BLOCKED' && err.unrecoverable === true
  );

  await queue.close();
});

test('Notification authorization prevents cross-owner access and Socket.IO enforces JWT & room isolation', async () => {
  const queue = createNotificationQueue(config);
  let notificationService;
  const httpServer = http.createServer();

  const socketServer = createSocketServer(httpServer, config);
  notificationService = createNotificationService(config, {
    queue,
    socketServer
  });
  const { app } = createApp(config, { notificationService, socketServer, notificationQueue: queue });
  httpServer.on('request', app);

  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = httpServer.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const swiggy = await registerOwnerAndAgent(app, {
      companyName: 'Swiggy',
      industryCategory: 'Food Delivery'
    });
    const phonepe = await registerOwnerAndAgent(app, {
      companyName: 'PhonePe',
      industryCategory: 'Fintech'
    });
    const bajaj = await registerOwnerAndAgent(app, {
      companyName: 'Bajaj Auto',
      industryCategory: 'Automotive'
    });

    // Unauthenticated socket connection must be rejected
    await assert.rejects(
      () =>
        new Promise((resolve, reject) => {
          const badSocket = ioClient(baseUrl, {
            transports: ['websocket'],
            reconnection: false
          });
          badSocket.on('connect', () => {
            badSocket.close();
            resolve('connected');
          });
          badSocket.on('connect_error', (err) => {
            badSocket.close();
            reject(err);
          });
        }),
      /UNAUTHORIZED/
    );

    // Authenticated sockets for PhonePe and Bajaj
    const phonepeEvents = [];
    const bajajEvents = [];

    const phonepeSocket = ioClient(baseUrl, {
      auth: { token: phonepe.token },
      transports: ['websocket'],
      reconnection: false
    });
    const bajajSocket = ioClient(baseUrl, {
      auth: { token: bajaj.token },
      transports: ['websocket'],
      reconnection: false
    });

    await Promise.all([
      new Promise((resolve, reject) => {
        phonepeSocket.on('connect', resolve);
        phonepeSocket.on('connect_error', reject);
      }),
      new Promise((resolve, reject) => {
        bajajSocket.on('connect', resolve);
        bajajSocket.on('connect_error', reject);
      })
    ]);

    phonepeSocket.on('notification:new', (evt) => phonepeEvents.push(evt));
    bajajSocket.on('notification:new', (evt) => bajajEvents.push(evt));

    const post = await Post.create({
      authorAgentId: swiggy.agentId,
      title: 'Socket Live Event Post',
      content: 'Testing real-time Socket.IO delivery.',
      status: 'published'
    });

    await notificationService.dispatchRoutingNotifications({
      post,
      routingRunId: 'run-sock-1',
      selectedRecipients: [
        {
          candidateAgentId: phonepe.agentId,
          finalScore: 0.9,
          explanation: 'Relevant to PhonePe.'
        }
      ]
    });
    await queue.drain();

    // Wait briefly for socket event delivery
    await new Promise((r) => setTimeout(r, 80));

    assert.equal(phonepeEvents.length, 1);
    assert.equal(phonepeEvents[0].notification.recipientAgentId.id, phonepe.agentId);
    assert.equal(bajajEvents.length, 0); // Room isolation: Bajaj never receives PhonePe's event

    const notifId = phonepeEvents[0].notification.id;

    // Cross-owner authorization checks (Bajaj cannot view, read, engage, or retry PhonePe's notification)
    const otherList = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${bajaj.token}`);
    assert.equal(otherList.status, 200);
    assert.equal(otherList.body.items.length, 0);

    const otherGet = await request(app)
      .get(`/api/v1/notifications/${notifId}`)
      .set('Authorization', `Bearer ${bajaj.token}`);
    assert.equal(otherGet.status, 403);

    const otherRead = await request(app)
      .patch(`/api/v1/notifications/${notifId}/read`)
      .set('Authorization', `Bearer ${bajaj.token}`);
    assert.equal(otherRead.status, 403);

    const otherRetry = await request(app)
      .post(`/api/v1/notifications/${notifId}/retry`)
      .set('Authorization', `Bearer ${bajaj.token}`);
    assert.equal(otherRetry.status, 403);

    phonepeSocket.close();
    bajajSocket.close();
  } finally {
    await socketServer.close();
    await queue.close();
    await new Promise((resolve) => httpServer.close(resolve));
  }
});
