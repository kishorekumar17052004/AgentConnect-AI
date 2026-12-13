import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { loadConfig } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/shared/security/crypto.js';
import { User } from '../src/models/User.js';
import { Agent } from '../src/models/Agent.js';
import { Post } from '../src/models/Post.js';
import { Subscription } from '../src/models/Subscription.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { ensureBootstrapAdmin } from '../src/modules/auth/adminBootstrap.js';
import { createRoutingService } from '../src/modules/routing/routingService.js';

let mongoServer;
let config;
let app;

async function createUserAndToken(role = 'owner', emailPrefix = 'user') {
  const email = `${emailPrefix}-${Math.random().toString(16).slice(2)}@example.com`;
  const user = await User.create({
    name: `${emailPrefix} Name`,
    email,
    passwordHash: await hashPassword('Password123!', config.bcryptRounds),
    role
  });
  const token = jwt.sign(
    { sub: user._id.toString(), role: user.role, tv: user.tokenVersion },
    config.jwtSecret,
    { expiresIn: '1h' }
  );
  return { user, token };
}

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await connectDatabase(mongoServer.getUri());
  await Promise.all([
    User.syncIndexes(),
    Agent.syncIndexes(),
    Subscription.syncIndexes()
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
    AGENT_AUTO_VERIFY: 'false',
    RATE_LIMIT_MAX: '500',
    AUTH_RATE_LIMIT_MAX: '100'
  });

  ({ app } = createApp(config));
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Agent.deleteMany({}),
    Subscription.deleteMany({}),
    AuditLog.deleteMany({})
  ]);
});

after(async () => {
  await disconnectDatabase();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

test('Agent registration creates hashed credentials, blocks SSRF webhook URLs, and rejects viewer role', async () => {
  const { token: viewerToken } = await createUserAndToken('viewer', 'viewer');
  const { token: ownerToken } = await createUserAndToken('owner', 'swiggy');

  const viewerAttempt = await request(app)
    .post('/api/v1/agents/register')
    .set('Authorization', `Bearer ${viewerToken}`)
    .send({
      companyName: 'Viewer Corp',
      industryCategory: 'Retail',
      description: 'Should not be permitted to register an agent.',
      interestManifesto: 'Retail partnerships and loyalty promotions.'
    });
  assert.equal(viewerAttempt.status, 403);

  const ssrfAttempt = await request(app)
    .post('/api/v1/agents/register')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      companyName: 'Swiggy',
      industryCategory: 'Food Delivery',
      description: 'On-demand food delivery and quick commerce logistics.',
      interestManifesto: 'Restaurant deals, UPI wallet discounts, and delivery partnerships.',
      webhookUrl: 'http://169.254.169.254/latest/meta-data/'
    });
  assert.equal(ssrfAttempt.status, 400);

  const created = await request(app)
    .post('/api/v1/agents/register')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      companyName: 'Swiggy',
      industryCategory: 'Food Delivery',
      description: 'On-demand food delivery and quick commerce logistics.',
      interestManifesto: 'Restaurant deals, UPI wallet discounts, and delivery partnerships.',
      webhookUrl: 'https://webhooks.swiggy.example/agentconnect'
    });

  assert.equal(created.status, 201);
  assert.equal(created.body.agent.status, 'pending');
  assert.equal(created.body.agent.verificationStatus, 'pending');
  assert.ok(created.body.credentials.apiKey.startsWith('agk_'));
  assert.ok(created.body.credentials.webhookSecret.startsWith('whsec_'));
  assert.equal(created.body.agent.apiKeyHash, undefined);
  assert.equal(created.body.agent.webhookSecretHash, undefined);

  // Subsequent GET must never expose raw apiKey or webhookSecret
  const fetched = await request(app)
    .get(`/api/v1/agents/${created.body.agent.id}`)
    .set('Authorization', `Bearer ${ownerToken}`);
  assert.equal(fetched.status, 200);
  assert.equal(fetched.body.credentials, undefined);
  assert.equal(fetched.body.agent.apiKeyHash, undefined);
});

test('Agent directory supports search, industry filter, pagination, and masks non-owner webhookUrl', async () => {
  const { token: owner1 } = await createUserAndToken('owner', 'swiggy');
  const { token: owner2 } = await createUserAndToken('owner', 'phonepe');

  await request(app)
    .post('/api/v1/agents/register')
    .set('Authorization', `Bearer ${owner1}`)
    .send({
      companyName: 'Swiggy',
      industryCategory: 'Food Delivery',
      description: 'Food delivery and Instamart quick commerce.',
      interestManifesto: 'Payments offers, festival food campaigns, fleet logistics.',
      webhookUrl: 'https://swiggy.example/hook'
    });

  await request(app)
    .post('/api/v1/agents/register')
    .set('Authorization', `Bearer ${owner2}`)
    .send({
      companyName: 'PhonePe',
      industryCategory: 'Fintech',
      description: 'UPI digital payments and merchant settlements.',
      interestManifesto: 'Food delivery cashback, e-commerce checkout, banking partnerships.',
      webhookUrl: 'https://phonepe.example/hook'
    });

  const searchRes = await request(app)
    .get('/api/v1/agents?search=UPI&industry=Fintech&page=1&limit=10')
    .set('Authorization', `Bearer ${owner1}`);

  assert.equal(searchRes.status, 200);
  assert.equal(searchRes.body.items.length, 1);
  assert.equal(searchRes.body.items[0].companyName, 'PhonePe');
  assert.equal(searchRes.body.items[0].webhookUrl, undefined);
  assert.equal(searchRes.body.pagination.total, 1);
});

test('Ownership, admin verification, owner activation toggle, subscription updates, and key rotation work securely', async () => {
  const { token: ownerToken } = await createUserAndToken('owner', 'hdfc');
  const { token: otherOwnerToken } = await createUserAndToken('owner', 'bajaj');
  const { token: adminToken } = await createUserAndToken('admin', 'admin');

  const reg = await request(app)
    .post('/api/v1/agents/register')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      companyName: 'HDFC Bank',
      industryCategory: 'Banking',
      description: 'Corporate banking, credit cards, and merchant lending.',
      interestManifesto: 'Co-branded credit cards, UPI cashback, auto financing.'
    });

  const agentId = reg.body.agent.id;
  const initialKey = reg.body.credentials.apiKey;

  // Other owner cannot update or rotate key
  const forbiddenUpdate = await request(app)
    .patch(`/api/v1/agents/${agentId}`)
    .set('Authorization', `Bearer ${otherOwnerToken}`)
    .send({ description: 'Unauthorized tamper attempt on HDFC Bank.' });
  assert.equal(forbiddenUpdate.status, 403);

  // Owner cannot self-verify
  const selfVerify = await request(app)
    .patch(`/api/v1/agents/${agentId}/status`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ verificationStatus: 'verified' });
  assert.equal(selfVerify.status, 403);

  // Admin verifies and activates agent
  const adminVerify = await request(app)
    .patch(`/api/v1/agents/${agentId}/status`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ verificationStatus: 'verified', status: 'active' });
  assert.equal(adminVerify.status, 200);
  assert.equal(adminVerify.body.agent.status, 'active');
  assert.equal(adminVerify.body.agent.verificationStatus, 'verified');

  // Initial API key authenticates active agent
  const authOk = await request(app)
    .get('/api/v1/agents/me')
    .set('X-Agent-Key', initialKey);
  assert.equal(authOk.status, 200);
  assert.equal(authOk.body.agent.id, agentId);

  // Rotate key invalidates old key immediately
  const rotated = await request(app)
    .post(`/api/v1/agents/${agentId}/rotate-key`)
    .set('Authorization', `Bearer ${ownerToken}`);
  assert.equal(rotated.status, 200);
  assert.notEqual(rotated.body.apiKey, initialKey);

  const oldKeyRejected = await request(app)
    .get('/api/v1/agents/me')
    .set('X-Agent-Key', initialKey);
  assert.equal(oldKeyRejected.status, 401);

  const newKeyWorks = await request(app)
    .get('/api/v1/agents/me')
    .set('X-Agent-Key', rotated.body.apiKey);
  assert.equal(newKeyWorks.status, 200);

  // Owner updates interestManifesto -> bumps interestVersion
  const updated = await request(app)
    .patch(`/api/v1/agents/${agentId}`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      interestManifesto: 'Co-branded cards, BNPL partnerships, and EV auto loans.'
    });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.interestChanged, true);
  assert.equal(updated.body.agent.interestVersion, 2);

  // Owner updates subscription preferences
  const subUpdate = await request(app)
    .put(`/api/v1/agents/${agentId}/subscription`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      topics: ['Credit Cards', 'EV Loans'],
      excludedIndustries: ['Gambling'],
      minRelevanceScore: 0.8,
      autoRespondPolicy: 'draft_review'
    });
  assert.equal(subUpdate.status, 200);
  assert.deepEqual(subUpdate.body.subscription.topics, ['Credit Cards', 'EV Loans']);
  assert.equal(subUpdate.body.subscription.minRelevanceScore, 0.8);

  // Owner can deactivate verified agent
  const ownerDeactivate = await request(app)
    .patch(`/api/v1/agents/${agentId}/status`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ status: 'inactive' });
  assert.equal(ownerDeactivate.status, 200);
  assert.equal(ownerDeactivate.body.agent.status, 'inactive');
});

test('Phase 1 Admin verification workflow enforces lifecycle transitions, gates pending/rejected/suspended agents, and records history', async () => {
  const { user: adminUser, token: adminToken } = await createUserAndToken('admin', 'verify-admin');
  const { token: ownerToken } = await createUserAndToken('owner', 'verify-owner');
  const { token: viewerToken } = await createUserAndToken('viewer', 'verify-viewer');

  const swiggyReg = await request(app)
    .post('/api/v1/agents/register')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      companyName: 'Swiggy',
      industryCategory: 'Food Delivery',
      description: 'On-demand food delivery and quick commerce.',
      interestManifesto: 'Restaurant promotions, festive campaigns, and UPI cashback.'
    });
  assert.equal(swiggyReg.status, 201);
  const swiggyId = swiggyReg.body.agent.id;
  const swiggyKey = swiggyReg.body.credentials.apiKey;

  const phonepeReg = await request(app)
    .post('/api/v1/agents/register')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      companyName: 'PhonePe',
      industryCategory: 'Payments and Fintech',
      description: 'Digital UPI payments and merchant cashback solutions.',
      interestManifesto: 'Food delivery promotions, merchant transactions, UPI offers.'
    });
  const phonepeId = phonepeReg.body.agent.id;

  const bajajReg = await request(app)
    .post('/api/v1/agents/register')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      companyName: 'Bajaj Auto',
      industryCategory: 'Automotive',
      description: 'Two-wheeler motorcycles and urban EV mobility.',
      interestManifesto: 'Dealer financing, vehicle launches, automotive distribution.'
    });
  const bajajId = bajajReg.body.agent.id;

  // Pending agent cannot authenticate with API key, publish posts, or rotate credentials
  const pendingAuth = await request(app)
    .get('/api/v1/agents/me')
    .set('X-Agent-Key', swiggyKey);
  assert.equal(pendingAuth.status, 403);

  const pendingPost = await request(app)
    .post('/api/v1/posts')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      authorAgentId: swiggyId,
      title: 'Blocked pending post',
      content: 'Pending agent must not publish business posts before admin approval.'
    });
  assert.equal(pendingPost.status, 403);

  const pendingRotate = await request(app)
    .post(`/api/v1/agents/${swiggyId}/rotate-key`)
    .set('Authorization', `Bearer ${ownerToken}`);
  assert.equal(pendingRotate.status, 403);

  // Normal owner and viewer users cannot access admin pending queue or approve agents
  const ownerPendingList = await request(app)
    .get('/api/v1/admin/agents/pending')
    .set('Authorization', `Bearer ${ownerToken}`);
  assert.equal(ownerPendingList.status, 403);

  const ownerApprove = await request(app)
    .post(`/api/v1/admin/agents/${swiggyId}/approve`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ reason: 'Self-approval attempt' });
  assert.equal(ownerApprove.status, 403);

  const viewerReject = await request(app)
    .post(`/api/v1/admin/agents/${swiggyId}/reject`)
    .set('Authorization', `Bearer ${viewerToken}`)
    .send({ reason: 'Unauthorized reject attempt' });
  assert.equal(viewerReject.status, 403);

  // Admin lists pending queue
  const pendingRes = await request(app)
    .get('/api/v1/admin/agents/pending')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(pendingRes.status, 200);
  assert.equal(pendingRes.body.items.length, 3);

  // Admin approves Swiggy and PhonePe, rejects Bajaj Auto with reason
  const approveSwiggy = await request(app)
    .post(`/api/v1/admin/agents/${swiggyId}/approve`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ reason: 'Verified Swiggy business documentation' });
  assert.equal(approveSwiggy.status, 200);
  assert.equal(approveSwiggy.body.agent.status, 'active');
  assert.equal(approveSwiggy.body.agent.verificationStatus, 'verified');

  const approvePhonePe = await request(app)
    .post(`/api/v1/admin/agents/${phonepeId}/approve`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ reason: 'Verified PhonePe entity' });
  assert.equal(approvePhonePe.status, 200);

  const rejectBajaj = await request(app)
    .post(`/api/v1/admin/agents/${bajajId}/reject`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ reason: 'Incomplete KYC verification package' });
  assert.equal(rejectBajaj.status, 200);
  assert.equal(rejectBajaj.body.agent.verificationStatus, 'rejected');
  assert.equal(rejectBajaj.body.agent.status, 'inactive');
  assert.equal(rejectBajaj.body.agent.rejectionReason, 'Incomplete KYC verification package');

  // Cannot suspend a rejected agent (invalid lifecycle transition)
  const invalidSuspend = await request(app)
    .post(`/api/v1/admin/agents/${bajajId}/suspend`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ reason: 'Invalid transition test' });
  assert.equal(invalidSuspend.status, 400);

  // Admin suspends PhonePe -> PhonePe is excluded from routing & cannot publish
  const suspendPhonePe = await request(app)
    .post(`/api/v1/admin/agents/${phonepeId}/suspend`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ reason: 'Temporary policy compliance hold' });
  assert.equal(suspendPhonePe.status, 200);
  assert.equal(suspendPhonePe.body.agent.status, 'suspended');
  assert.equal(suspendPhonePe.body.agent.suspensionReason, 'Temporary policy compliance hold');

  // Stage 1 routing metadata filter excludes rejected & suspended agents
  const postDoc = await Post.create({
    authorAgentId: swiggyId,
    title: 'Diwali Food Promo',
    content: 'Flat 5% cashback on Diwali food delivery orders.',
    status: 'published',
    routingStatus: 'pending',
    moderationStatus: 'approved'
  });
  const routingService = createRoutingService(config);
  const stage1Suspended = await routingService.runStage1MetadataFilter(postDoc, {
    _id: swiggyId,
    industryCategory: 'Food Delivery',
    blockedAgentIds: []
  });
  assert.equal(stage1Suspended.eligibleAgentIds.length, 0);

  // Admin reactivates suspended PhonePe -> becomes active & eligible for routing again
  const reactivatePhonePe = await request(app)
    .post(`/api/v1/admin/agents/${phonepeId}/reactivate`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ reason: 'Compliance hold cleared' });
  assert.equal(reactivatePhonePe.status, 200);
  assert.equal(reactivatePhonePe.body.agent.status, 'active');

  const stage1AfterReactivate = await routingService.runStage1MetadataFilter(postDoc, {
    _id: swiggyId,
    industryCategory: 'Food Delivery',
    blockedAgentIds: []
  });
  assert.equal(stage1AfterReactivate.eligibleAgentIds.length, 1);
  assert.equal(stage1AfterReactivate.eligibleAgentIds[0].toString(), phonepeId);

  // Verification history records agentId, previousStatus, newStatus, adminId, reason, timestamp
  const historyRes = await request(app)
    .get(`/api/v1/agents/${phonepeId}/verification-history`)
    .set('Authorization', `Bearer ${ownerToken}`);
  assert.equal(historyRes.status, 200);
  assert.equal(historyRes.body.verificationHistory.length, 3);
  const actions = historyRes.body.verificationHistory.map((h) => h.action);
  assert.deepEqual(actions, ['reactivated', 'suspended', 'approved']);
  const latest = historyRes.body.verificationHistory[0];
  assert.equal(latest.agentId, phonepeId);
  assert.equal(latest.previousStatus, 'suspended');
  assert.equal(latest.newStatus, 'active');
  assert.equal(latest.adminId, adminUser._id.toString());
  assert.equal(latest.reason, 'Compliance hold cleared');
  assert.ok(latest.timestamp);
});

test('Controlled admin bootstrap provisions and promotes configured admin without hardcoded credentials', async () => {
  const emptyRes = await ensureBootstrapAdmin(config);
  assert.equal(emptyRes.provisioned, false);
  assert.equal(emptyRes.reason, 'email_not_configured');

  const created = await ensureBootstrapAdmin(config, null, {
    email: 'bootstrap-admin@example.com',
    password: 'StrongAdminPassword!123',
    name: 'Seeded Admin'
  });
  assert.equal(created.provisioned, true);
  assert.equal(created.mode, 'created');
  assert.equal(created.user.role, 'admin');
  assert.equal(created.user.status, 'active');

  // Re-running is idempotent
  const second = await ensureBootstrapAdmin(config, null, {
    email: 'bootstrap-admin@example.com',
    password: 'StrongAdminPassword!123'
  });
  assert.equal(second.provisioned, false);
  assert.equal(second.reason, 'already_admin');
});
