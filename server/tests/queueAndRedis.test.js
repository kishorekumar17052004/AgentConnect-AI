import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { loadConfig } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { createApp } from '../src/app.js';
import { createRoutingQueue } from '../src/modules/routing/routingQueue.js';
import { createNotificationQueue } from '../src/modules/notifications/notificationQueue.js';
import {
  maskRedisUrl,
  readWorkerHeartbeat,
  WORKER_HEARTBEAT_KEY
} from '../src/modules/notifications/redisManager.js';
import { hashPassword } from '../src/shared/security/crypto.js';
import { User } from '../src/models/User.js';
import { Agent } from '../src/models/Agent.js';
import { Subscription } from '../src/models/Subscription.js';
import { Post } from '../src/models/Post.js';
import { RoutingJobRequest } from '../src/models/RoutingJobRequest.js';
import { DeadLetterRecord } from '../src/models/DeadLetterRecord.js';
import { AuditLog } from '../src/models/AuditLog.js';

let mongoServer;
let baseConfig;

async function isPortOpen(host, port, timeoutMs = 400) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const done = (result) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

function createFakeBullMqHarness({ initiallyConnected = true } = {}) {
  let connected = initiallyConnected;
  const jobs = new Map();
  const workers = [];
  const kv = new Map();

  const redisConnection = {
    get status() {
      return connected ? 'ready' : 'end';
    },
    async ping() {
      if (!connected) throw new Error('connect ECONNREFUSED 127.0.0.1:6379');
      return 'PONG';
    },
    async get(key) {
      if (!connected) throw new Error('Connection is closed');
      return kv.get(key) ?? null;
    },
    async set(key, value) {
      if (!connected) throw new Error('Connection is closed');
      kv.set(key, value);
      return 'OK';
    },
    async del(key) {
      kv.delete(key);
      return 1;
    },
    async quit() {
      connected = false;
    }
  };

  class FakeQueue {
    constructor(name, opts) {
      this.name = name;
      this.opts = opts;
    }
    async getJob(jobId) {
      const rec = jobs.get(jobId);
      if (!rec) return null;
      return {
        ...rec,
        async getState() {
          return rec.state;
        }
      };
    }
    async add(name, data, opts = {}) {
      if (!connected) {
        throw new Error('connect ECONNREFUSED 127.0.0.1:6379');
      }
      const jobId = opts.jobId || `job-${jobs.size + 1}`;
      const rec = {
        id: jobId,
        name,
        data,
        opts,
        attemptsMade: 0,
        state: 'waiting'
      };
      jobs.set(jobId, rec);
      for (const worker of workers) {
        queueMicrotask(() => worker._runJob(rec));
      }
      return rec;
    }
    async getJobCounts() {
      const counts = { waiting: 0, active: 0, delayed: 0, failed: 0, completed: 0 };
      for (const j of jobs.values()) {
        if (counts[j.state] !== undefined) counts[j.state] += 1;
      }
      return counts;
    }
    async close() {}
  }

  class FakeWorker {
    constructor(name, processor, opts) {
      this.name = name;
      this.processor = processor;
      this.opts = opts;
      this.listeners = new Map();
      workers.push(this);
    }
    on(event, fn) {
      if (!this.listeners.has(event)) this.listeners.set(event, []);
      this.listeners.get(event).push(fn);
    }
    async _emit(event, ...args) {
      for (const fn of this.listeners.get(event) || []) {
        await fn(...args);
      }
    }
    async _runJob(rec) {
      const maxAttempts = rec.opts?.attempts || 1;
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        rec.state = 'active';
        rec.attemptsMade = attempt;
        await this._emit('active', rec);
        try {
          await this.processor(rec);
          rec.state = 'completed';
          await this._emit('completed', rec);
          return;
        } catch (err) {
          if (attempt >= maxAttempts) {
            rec.state = 'failed';
            await this._emit('failed', rec, err);
            return;
          }
          rec.state = 'delayed';
          await this._emit('failed', rec, err);
        }
      }
    }
    async close() {}
  }

  return {
    redisConnection,
    QueueClass: FakeQueue,
    WorkerClass: FakeWorker,
    jobs,
    setConnected(val) {
      connected = val;
    },
    setHeartbeat(payload) {
      kv.set(WORKER_HEARTBEAT_KEY, JSON.stringify(payload));
    }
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
    RoutingJobRequest.syncIndexes(),
    DeadLetterRecord.syncIndexes()
  ]);

  baseConfig = loadConfig({
    NODE_ENV: 'test',
    PORT: '5000',
    MONGODB_URI: mongoServer.getUri(),
    LOG_LEVEL: 'silent',
    JWT_SECRET: 'test-jwt-secret-at-least-16-chars',
    AGENT_KEY_PEPPER: 'test-agent-pepper-at-least-16-chars',
    BCRYPT_ROUNDS: '4',
    REDIS_URL: 'redis://user:supersecret@127.0.0.1:6379',
    USE_REDIS_QUEUE: 'true',
    ROUTING_QUEUE_CONCURRENCY: '4',
    ROUTING_QUEUE_MAX_RETRIES: '2',
    ROUTING_QUEUE_RETRY_BASE_DELAY_MS: '50'
  });
});

after(async () => {
  await disconnectDatabase();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Agent.deleteMany({}),
    Subscription.deleteMany({}),
    Post.deleteMany({}),
    RoutingJobRequest.deleteMany({}),
    DeadLetterRecord.deleteMany({}),
    AuditLog.deleteMany({})
  ]);
});

test('maskRedisUrl redacts credentials and BullMQ factory rejects in-memory fallback in production', () => {
  assert.equal(
    maskRedisUrl('redis://alice:top-secret-pw@redis.internal:6379/0'),
    'redis://***:***@redis.internal:6379/0'
  );

  const tamperedProdConfig = { ...baseConfig, nodeEnv: 'production', useRedisQueue: false };
  assert.throws(() => createRoutingQueue(tamperedProdConfig), /in-memory queue fallback is disabled/i);
  assert.throws(
    () => createNotificationQueue(tamperedProdConfig),
    /in-memory queue fallback is disabled/i
  );
});

test('BullMQ Redis queue enqueues jobs, prevents duplicate jobs by jobId, supports retries, and records exhausted failures', async () => {
  const harness = createFakeBullMqHarness({ initiallyConnected: true });
  const routingQueue = createRoutingQueue(baseConfig, {
    redisConnection: harness.redisConnection,
    QueueClass: harness.QueueClass,
    WorkerClass: harness.WorkerClass
  });

  assert.equal(routingQueue.backend, 'bullmq_redis');
  const conn = await routingQueue.verifyConnection();
  assert.equal(conn.connected, true);

  let attemptsSeen = 0;
  let failedCallbackData = null;

  routingQueue.onJobFailed(async (job, err) => {
    failedCallbackData = { jobId: job.id, attemptsMade: job.attemptsMade, error: err.message };
  });

  routingQueue.startWorker(async (job) => {
    attemptsSeen += 1;
    if (job.data.shouldAlwaysFail) {
      throw new Error('Simulated persistent downstream error');
    }
    if (attemptsSeen < 2) {
      throw new Error('Transient worker error');
    }
  });

  // First job succeeds on retry #2
  const first = await routingQueue.enqueue(
    'process-routing',
    { routingJobRequestId: 'req-1', postId: 'post-1', routingVersion: 1 },
    { jobId: 'route:post-1:v1' }
  );
  assert.equal(first.deduplicated, false);

  // Duplicate enqueue returns deduplicated: true without queuing a second job
  const dup = await routingQueue.enqueue(
    'process-routing',
    { routingJobRequestId: 'req-1', postId: 'post-1', routingVersion: 1 },
    { jobId: 'route:post-1:v1' }
  );
  assert.equal(dup.deduplicated, true);

  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(attemptsSeen, 2);
  assert.equal(harness.jobs.get('route:post-1:v1')?.state, 'completed');

  // Exhausted failure invokes onJobFailed
  await routingQueue.enqueue(
    'process-routing',
    { routingJobRequestId: 'req-fail', postId: 'post-fail', routingVersion: 1, shouldAlwaysFail: true },
    { jobId: 'route:post-fail:v1' }
  );
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.deepEqual(failedCallbackData, {
    jobId: 'route:post-fail:v1',
    attemptsMade: 3,
    error: 'Simulated persistent downstream error'
  });

  await routingQueue.close();
});

test('Redis disconnection exposes 503 degraded /api/v1/health, prevents silent queued state, and records RoutingJobRequest failure', async () => {
  const harness = createFakeBullMqHarness({ initiallyConnected: true });
  harness.setHeartbeat({
    pid: 4242,
    updatedAt: new Date().toISOString(),
    queues: ['post-routing', 'notification-delivery']
  });

  const routingQueue = createRoutingQueue(baseConfig, {
    redisConnection: harness.redisConnection,
    QueueClass: harness.QueueClass,
    WorkerClass: harness.WorkerClass
  });
  const notificationQueue = createNotificationQueue(baseConfig, {
    redisConnection: harness.redisConnection,
    QueueClass: harness.QueueClass,
    WorkerClass: harness.WorkerClass
  });

  const { app, routingService } = createApp(baseConfig, {
    routingQueue,
    notificationQueue
  });

  // Healthy while Redis responds PONG
  const okHealth = await request(app).get('/api/v1/health');
  assert.equal(okHealth.status, 200);
  assert.equal(okHealth.body.status, 'ok');
  assert.equal(okHealth.body.queues.routing.backend, 'bullmq_redis');
  assert.equal(okHealth.body.queues.routing.redisConnected, true);
  assert.equal(okHealth.body.worker.status, 'active');

  // Simulate Redis disconnect
  harness.setConnected(false);

  const degradedHealth = await request(app).get('/api/v1/health');
  assert.equal(degradedHealth.status, 503);
  assert.equal(degradedHealth.body.status, 'degraded');
  assert.equal(degradedHealth.body.queues.routing.redisConnected, false);
  assert.equal(degradedHealth.body.worker.status, 'degraded');

  // Publishing a post while Redis is disconnected persists Post but records failed RoutingJobRequest (no silent queued state)
  const owner = await User.create({
    name: 'Swiggy Owner',
    email: 'swiggy-redis@example.com',
    passwordHash: await hashPassword('Password123!', 4),
    role: 'owner'
  });
  const token = jwt.sign(
    { sub: owner._id.toString(), role: owner.role, tv: owner.tokenVersion },
    baseConfig.jwtSecret,
    { expiresIn: '1h' }
  );
  const agent = await Agent.create({
    ownerUserId: owner._id,
    companyName: 'Swiggy',
    industryCategory: 'Food Delivery',
    description: 'Food delivery and instant groceries.',
    interestManifesto: 'UPI cashback and restaurant promotions.',
    apiKeyPrefix: 'agk_12345678',
    apiKeyHash: 'hash-placeholder',
    status: 'active',
    verificationStatus: 'verified'
  });

  const postRes = await request(app)
    .post('/api/v1/posts')
    .set('Authorization', `Bearer ${token}`)
    .send({
      authorAgentId: agent._id.toString(),
      title: 'Diwali 5% Food Promo',
      content: 'Flat 5% cashback on Diwali food delivery orders.'
    });
  assert.equal(postRes.status, 503);
  assert.equal(postRes.body.error.code, 'QUEUE_UNAVAILABLE');

  const persistedPost = await Post.findOne({ authorAgentId: agent._id }).lean();
  assert.ok(persistedPost);
  assert.equal(persistedPost.routingStatus, 'failed');

  const jobReq = await RoutingJobRequest.findOne({ postId: persistedPost._id }).lean();
  assert.ok(jobReq);
  assert.equal(jobReq.status, 'failed');
  assert.match(jobReq.lastError, /Redis disconnected|ECONNREFUSED/i);

  // Explicit worker failure handler writes DeadLetterRecord + AuditLog
  await routingService.handleRoutingJobFailure(
    {
      id: 'route:dlq-test',
      name: 'process-routing',
      data: { routingJobRequestId: jobReq._id.toString(), postId: persistedPost._id.toString() },
      attemptsMade: 3
    },
    new Error('Exhausted BullMQ routing retries')
  );
  const dlq = await DeadLetterRecord.findOne({ jobId: 'route:dlq-test' }).lean();
  assert.ok(dlq);
  assert.equal(dlq.errorCode, 'ROUTING_JOB_FAILED');

  const beatCheck = await readWorkerHeartbeat(null);
  assert.equal(beatCheck.active, false);
});

test('Live Redis connection check (executed against TEST_REDIS_URL or 127.0.0.1:6379 when running)', async (t) => {
  const liveRedisUrl = process.env.TEST_REDIS_URL || 'redis://127.0.0.1:6379';
  const parsed = new URL(liveRedisUrl);
  const reachable = await isPortOpen(parsed.hostname, Number(parsed.port || 6379));
  if (!reachable) {
    t.skip(`Redis is not listening on ${parsed.hostname}:${parsed.port || 6379}`);
    return;
  }

  const liveQueue = createRoutingQueue({ ...baseConfig, redisUrl: liveRedisUrl, useRedisQueue: true });
  try {
    const pingRes = await liveQueue.verifyConnection(3000);
    assert.equal(pingRes.connected, true);
    const enq = await liveQueue.enqueue('health-probe', { routingJobRequestId: 'probe-1' }, { jobId: `probe-${Date.now()}` });
    assert.equal(enq.deduplicated, false);
  } finally {
    await liveQueue.close();
  }
});
