import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { User } from '../src/models/User.js';
import { Agent } from '../src/models/Agent.js';
import { Subscription } from '../src/models/Subscription.js';

let mongoServer;

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await connectDatabase(mongoServer.getUri());
  await Promise.all([User.syncIndexes(), Agent.syncIndexes(), Subscription.syncIndexes()]);
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Agent.deleteMany({}),
    Subscription.deleteMany({})
  ]);
});

after(async () => {
  await disconnectDatabase();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

test('User model normalizes email, enforces uniqueness, and omits passwordHash in JSON', async () => {
  const user = await User.create({
    name: 'Swiggy Owner',
    email: '  Owner@Swiggy.Example  ',
    passwordHash: 'hashed-secret-value',
    role: 'owner'
  });

  assert.equal(user.email, 'owner@swiggy.example');
  const serialized = user.toJSON();
  assert.equal(serialized.passwordHash, undefined);
  assert.ok(serialized.id);

  await assert.rejects(
    () =>
      User.create({
        name: 'Duplicate',
        email: 'owner@swiggy.example',
        passwordHash: 'another-hash'
      }),
    (err) => err.code === 11000
  );
});

test('Agent model validates required fields, score bounds, and strips sensitive hashes', async () => {
  const ownerId = new mongoose.Types.ObjectId();

  await assert.rejects(
    () =>
      Agent.create({
        ownerUserId: ownerId,
        companyName: 'A',
        industryCategory: 'Fintech',
        description: 'short',
        interestManifesto: 'short',
        apiKeyPrefix: 'agk_12345678',
        apiKeyHash: 'hash',
        trustScore: 1.5
      }),
    (err) => err.name === 'ValidationError'
  );

  const agent = await Agent.create({
    ownerUserId: ownerId,
    companyName: 'PhonePe',
    industryCategory: 'Fintech',
    description: 'Digital payments and merchant cashback partnerships.',
    interestManifesto: 'Interested in food delivery, e-commerce, and UPI co-marketing.',
    apiKeyPrefix: 'agk_12345678',
    apiKeyHash: 'secret-api-hash',
    webhookSecretHash: 'secret-webhook-hash'
  });

  const json = agent.toJSON();
  assert.equal(json.apiKeyHash, undefined);
  assert.equal(json.webhookSecretHash, undefined);
  assert.equal(json.interestEmbedding, undefined);
  assert.equal(json.status, 'pending');
  assert.equal(json.verificationStatus, 'pending');
});

test('Subscription model enforces unique agentId and relevance score bounds', async () => {
  const agentId = new mongoose.Types.ObjectId();
  const sub = await Subscription.create({
    agentId,
    topics: ['UPI', 'Cashback'],
    minRelevanceScore: 0.75,
    autoRespondPolicy: 'draft_review'
  });

  assert.equal(sub.autoRespondPolicy, 'draft_review');

  await assert.rejects(
    () => Subscription.create({ agentId, minRelevanceScore: 0.5 }),
    (err) => err.code === 11000
  );

  await assert.rejects(
    () =>
      Subscription.create({
        agentId: new mongoose.Types.ObjectId(),
        minRelevanceScore: 1.2
      }),
    (err) => err.name === 'ValidationError'
  );
});
