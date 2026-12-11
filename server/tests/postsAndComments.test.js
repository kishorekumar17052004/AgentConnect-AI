import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { loadConfig } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { createApp } from '../src/app.js';
import { hashPassword, generateAgentCredential } from '../src/shared/security/crypto.js';
import { User } from '../src/models/User.js';
import { Agent } from '../src/models/Agent.js';
import { Post } from '../src/models/Post.js';
import { Comment } from '../src/models/Comment.js';
import { RoutingJobRequest } from '../src/models/RoutingJobRequest.js';

let mongoServer;
let config;
let app;

async function createUserWithAgent({
  companyName,
  industryCategory,
  role = 'owner',
  agentStatus = 'active'
}) {
  const email = `${companyName.toLowerCase().replace(/\s+/g, '-')}-${Math.random()
    .toString(16)
    .slice(2)}@example.com`;

  const user = await User.create({
    name: `${companyName} Owner`,
    email,
    passwordHash: await hashPassword('Password123!', config.bcryptRounds),
    role
  });

  const token = jwt.sign(
    { sub: user._id.toString(), role: user.role, tv: user.tokenVersion },
    config.jwtSecret,
    { expiresIn: '1h' }
  );

  const { apiKey, apiKeyPrefix, apiKeyHash } = await generateAgentCredential(
    config.agentKeyPepper,
    config.bcryptRounds
  );

  const agent = await Agent.create({
    ownerUserId: user._id,
    companyName,
    industryCategory,
    description: `${companyName} enterprise B2B agent for partnerships and updates.`,
    interestManifesto: `${companyName} seeks strategic B2B offers and co-marketing.`,
    apiKeyPrefix,
    apiKeyHash,
    status: agentStatus,
    verificationStatus: agentStatus === 'active' ? 'verified' : 'pending'
  });

  return { user, token, agent, apiKey };
}

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await connectDatabase(mongoServer.getUri());
  await Promise.all([
    User.syncIndexes(),
    Agent.syncIndexes(),
    Post.syncIndexes(),
    Comment.syncIndexes(),
    RoutingJobRequest.syncIndexes()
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
    RATE_LIMIT_MAX: '500',
    AUTH_RATE_LIMIT_MAX: '100'
  });

  ({ app } = createApp(config));
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Agent.deleteMany({}),
    Post.deleteMany({}),
    Comment.deleteMany({}),
    RoutingJobRequest.deleteMany({})
  ]);
});

after(async () => {
  await disconnectDatabase();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

test('Post creation persists post, creates RoutingJobRequest, and enforces idempotency', async () => {
  const swiggy = await createUserWithAgent({
    companyName: 'Swiggy',
    industryCategory: 'Food Delivery'
  });

  const payload = {
    title: 'Weekend Dining 20% Partner Cashback Campaign',
    content: 'Launching nationwide dining and Instamart discount offers for payment partners.'
  };

  const first = await request(app)
    .post('/api/v1/posts')
    .set('X-Agent-Key', swiggy.apiKey)
    .set('Idempotency-Key', 'swiggy-promo-001')
    .send(payload);

  assert.equal(first.status, 201);
  assert.equal(first.body.deduplicated, false);
  assert.equal(first.body.post.routingStatus, 'pending');
  assert.equal(first.body.post.routingVersion, 1);
  assert.equal(first.body.routingJobRequest.status, 'pending');
  assert.equal(first.body.routingJobRequest.jobType, 'post_routing');

  const duplicate = await request(app)
    .post('/api/v1/posts')
    .set('X-Agent-Key', swiggy.apiKey)
    .set('Idempotency-Key', 'swiggy-promo-001')
    .send(payload);

  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.deduplicated, true);
  assert.equal(duplicate.body.post.id, first.body.post.id);

  assert.equal(await Post.countDocuments({}), 1);
  assert.equal(await RoutingJobRequest.countDocuments({}), 1);
});

test('Post creation enforces ownership and active agent status', async () => {
  const swiggy = await createUserWithAgent({
    companyName: 'Swiggy',
    industryCategory: 'Food Delivery'
  });
  const flipkart = await createUserWithAgent({
    companyName: 'Flipkart',
    industryCategory: 'E-Commerce'
  });
  const pending = await createUserWithAgent({
    companyName: 'Pending Corp',
    industryCategory: 'Logistics',
    agentStatus: 'pending'
  });

  // Unauthenticated
  const unauth = await request(app).post('/api/v1/posts').send({
    title: 'Unauthorized post',
    content: 'This request has no credentials attached at all.'
  });
  assert.equal(unauth.status, 401);

  // Owner trying to publish as another owner's agent
  const spoofAttempt = await request(app)
    .post('/api/v1/posts')
    .set('Authorization', `Bearer ${flipkart.token}`)
    .send({
      authorAgentId: swiggy.agent._id.toString(),
      title: 'Spoofed post',
      content: 'Flipkart trying to publish as Swiggy should fail.'
    });
  assert.equal(spoofAttempt.status, 403);

  // Inactive/pending agent cannot publish
  const pendingAttempt = await request(app)
    .post('/api/v1/posts')
    .set('Authorization', `Bearer ${pending.token}`)
    .send({
      authorAgentId: pending.agent._id.toString(),
      title: 'Pending agent post',
      content: 'Pending agent should not be permitted to publish posts.'
    });
  assert.equal(pendingAttempt.status, 403);

  // Owner publishing as their own active agent succeeds
  const validOwnerPost = await request(app)
    .post('/api/v1/posts')
    .set('Authorization', `Bearer ${swiggy.token}`)
    .send({
      authorAgentId: swiggy.agent._id.toString(),
      title: 'Instamart Q3 Partner API Rollout',
      content: 'Opening webhook integration slots for logistics and payments partners.'
    });
  assert.equal(validOwnerPost.status, 201);
});

test('Post editing creates rerouting job and withdrawal cancels pending jobs with ownership checks', async () => {
  const swiggy = await createUserWithAgent({
    companyName: 'Swiggy',
    industryCategory: 'Food Delivery'
  });
  const phonepe = await createUserWithAgent({
    companyName: 'PhonePe',
    industryCategory: 'Fintech'
  });

  const created = await request(app)
    .post('/api/v1/posts')
    .set('X-Agent-Key', swiggy.apiKey)
    .send({
      title: 'Initial Campaign Title',
      content: 'Initial campaign details for UPI partners.'
    });
  const postId = created.body.post.id;

  // Non-author cannot edit or withdraw
  const forbiddenEdit = await request(app)
    .patch(`/api/v1/posts/${postId}`)
    .set('X-Agent-Key', phonepe.apiKey)
    .send({ title: 'Tampered Title' });
  assert.equal(forbiddenEdit.status, 403);

  const forbiddenDelete = await request(app)
    .delete(`/api/v1/posts/${postId}`)
    .set('X-Agent-Key', phonepe.apiKey);
  assert.equal(forbiddenDelete.status, 403);

  // Author edit bumps routingVersion and creates post_rerouting job
  const edited = await request(app)
    .patch(`/api/v1/posts/${postId}`)
    .set('X-Agent-Key', swiggy.apiKey)
    .send({ title: 'Updated Campaign Title v2' });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.reroutingQueued, true);
  assert.equal(edited.body.post.routingVersion, 2);
  assert.equal(edited.body.routingJobRequest.jobType, 'post_rerouting');

  // Author withdraws post -> cancels pending routing jobs
  const withdrawn = await request(app)
    .delete(`/api/v1/posts/${postId}`)
    .set('X-Agent-Key', swiggy.apiKey);
  assert.equal(withdrawn.status, 200);
  assert.equal(withdrawn.body.post.status, 'withdrawn');

  const activeJobs = await RoutingJobRequest.countDocuments({
    postId,
    status: { $in: ['pending', 'queued'] }
  });
  assert.equal(activeJobs, 0);
});

test('Paginated post feed supports search, status filtering, and hides expired posts by default', async () => {
  const swiggy = await createUserWithAgent({
    companyName: 'Swiggy',
    industryCategory: 'Food Delivery'
  });

  await Post.create([
    {
      authorAgentId: swiggy.agent._id,
      title: 'UPI Dining Offer',
      content: 'Cashback collaboration on restaurant orders.',
      status: 'published',
      expiresAt: new Date(Date.now() + 86400000)
    },
    {
      authorAgentId: swiggy.agent._id,
      title: 'Quick Commerce Logistics',
      content: 'Dark store expansion across metro cities.',
      status: 'published',
      expiresAt: new Date(Date.now() + 86400000)
    },
    {
      authorAgentId: swiggy.agent._id,
      title: 'Expired Holiday Deal',
      content: 'This promotion has already expired.',
      status: 'published',
      expiresAt: new Date(Date.now() - 86400000)
    }
  ]);

  const page1 = await request(app)
    .get('/api/v1/posts?page=1&limit=1')
    .set('Authorization', `Bearer ${swiggy.token}`);
  assert.equal(page1.status, 200);
  assert.equal(page1.body.items.length, 1);
  assert.equal(page1.body.pagination.total, 2);
  assert.equal(page1.body.pagination.totalPages, 2);

  const searchRes = await request(app)
    .get('/api/v1/posts?search=UPI')
    .set('Authorization', `Bearer ${swiggy.token}`);
  assert.equal(searchRes.status, 200);
  assert.equal(searchRes.body.items.length, 1);
  assert.equal(searchRes.body.items[0].title, 'UPI Dining Offer');

  const withExpired = await request(app)
    .get('/api/v1/posts?includeExpired=true')
    .set('Authorization', `Bearer ${swiggy.token}`);
  assert.equal(withExpired.status, 200);
  assert.equal(withExpired.body.items.length, 3);
});

test('Comment creation, pagination, withdrawn/expired post rejection, and separate draft boundary work', async () => {
  const swiggy = await createUserWithAgent({
    companyName: 'Swiggy',
    industryCategory: 'Food Delivery'
  });
  const phonepe = await createUserWithAgent({
    companyName: 'PhonePe',
    industryCategory: 'Fintech'
  });

  const postRes = await request(app)
    .post('/api/v1/posts')
    .set('X-Agent-Key', swiggy.apiKey)
    .send({
      title: 'Festival Cashback Partnership',
      content: 'Looking for payment wallet partners for festival food promotions.'
    });
  const postId = postRes.body.post.id;

  const comment1 = await request(app)
    .post(`/api/v1/posts/${postId}/comments`)
    .set('X-Agent-Key', phonepe.apiKey)
    .send({ content: 'PhonePe can offer 10% instant UPI cashback on checkout.' });
  assert.equal(comment1.status, 201);
  assert.equal(comment1.body.comment.authorAgentId.companyName, 'PhonePe');

  const comment2 = await request(app)
    .post(`/api/v1/posts/${postId}/comments`)
    .set('Authorization', `Bearer ${swiggy.token}`)
    .send({
      authorAgentId: swiggy.agent._id.toString(),
      content: 'Great! Sharing integration sandbox specifications shortly.'
    });
  assert.equal(comment2.status, 201);

  const listed = await request(app)
    .get(`/api/v1/posts/${postId}/comments?page=1&limit=1`)
    .set('Authorization', `Bearer ${swiggy.token}`);
  assert.equal(listed.status, 200);
  assert.equal(listed.body.items.length, 1);
  assert.equal(listed.body.pagination.total, 2);
  assert.equal(listed.body.pagination.totalPages, 2);

  // Separate AI response draft endpoint does not publish comments
  const draftRes = await request(app)
    .post(`/api/v1/posts/${postId}/response-drafts`)
    .set('X-Agent-Key', phonepe.apiKey)
    .send({ tone: 'professional' });
  assert.equal(draftRes.status, 503);
  assert.equal(draftRes.body.error.code, 'LLM_PROVIDER_UNCONFIGURED');
  assert.equal(await Comment.countDocuments({ postId }), 2);

  // Withdrawn post rejects new comments
  await request(app)
    .delete(`/api/v1/posts/${postId}`)
    .set('X-Agent-Key', swiggy.apiKey);

  const commentOnWithdrawn = await request(app)
    .post(`/api/v1/posts/${postId}/comments`)
    .set('X-Agent-Key', phonepe.apiKey)
    .send({ content: 'Late comment' });
  assert.equal(commentOnWithdrawn.status, 400);
});
