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
import { RoutingJobRequest } from '../src/models/RoutingJobRequest.js';
import { createEmbeddingService } from '../src/modules/embeddings/embeddingService.js';
import {
  buildAgentVectorIndexDefinition,
  buildVectorSearchPipeline,
  createVectorSearchService
} from '../src/modules/embeddings/vectorSearchService.js';
import {
  EmbeddingValidationError,
  IncompatibleEmbeddingError,
  VectorIndexUnavailableError
} from '../src/modules/embeddings/embeddingErrors.js';

let mongoServer;
let config;

function makeKeywordEmbedding(text) {
  const lower = text.toLowerCase();
  const dims = [
    /(food|dining|restaurant|swiggy|delivery|grocery)/.test(lower) ? 1 : 0.05,
    /(upi|payment|cashback|fintech|wallet|bank|credit)/.test(lower) ? 1 : 0.05,
    /(logistics|fleet|cold-chain|warehouse|freight|truck)/.test(lower) ? 1 : 0.05,
    /(cloud|security|saas|enterprise|soc2|compliance)/.test(lower) ? 1 : 0.05
  ];
  const norm = Math.hypot(...dims);
  return dims.map((v) => Number((v / norm).toFixed(6)));
}

function createFakeFetch(callCounter = { count: 0 }, overrides = {}) {
  return async (_url, init) => {
    callCounter.count += 1;
    const body = JSON.parse(init.body);
    const vector = overrides.vectorForText
      ? overrides.vectorForText(body.input)
      : makeKeywordEmbedding(body.input);
    return new Response(JSON.stringify({ data: [{ embedding: vector }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    });
  };
}

async function seedUserAndAgent({
  companyName,
  industryCategory,
  interestManifesto,
  embeddingVector,
  embeddingProvider = 'openai',
  embeddingModel = 'text-embedding-3-small',
  embeddingVersion = 'v1',
  embeddingDimensions = 4,
  status = 'active',
  verificationStatus = 'verified'
}) {
  const user = await User.create({
    name: `${companyName} Owner`,
    email: `${companyName.toLowerCase().replace(/\s+/g, '-')}-${Math.random()
      .toString(16)
      .slice(2)}@example.com`,
    passwordHash: await hashPassword('Password123!', config.bcryptRounds),
    role: 'owner'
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
    description: `${companyName} enterprise B2B agent profile.`,
    interestManifesto,
    interestEmbedding: embeddingVector || makeKeywordEmbedding(interestManifesto),
    embeddingProvider,
    embeddingModel,
    embeddingVersion,
    embeddingDimensions,
    embeddingGeneratedAt: new Date(),
    apiKeyPrefix,
    apiKeyHash,
    status,
    verificationStatus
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
    AGENT_AUTO_VERIFY: 'true',
    EMBEDDING_PROVIDER: 'openai',
    EMBEDDING_API_KEY: 'sk-test-vector-key',
    EMBEDDING_MODEL: 'text-embedding-3-small',
    EMBEDDING_VERSION: 'v1',
    EMBEDDING_DIMENSIONS: '4',
    VECTOR_SEARCH_INDEX_NAME: 'agent_interest_vector_index',
    VECTOR_SEARCH_TOP_K: '5',
    VECTOR_SEARCH_NUM_CANDIDATES: '50'
  });
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Agent.deleteMany({}),
    Post.deleteMany({}),
    RoutingJobRequest.deleteMany({})
  ]);
});

after(async () => {
  await disconnectDatabase();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

test('buildAgentVectorIndexDefinition creates cosine similarity index with compatibility filters', () => {
  const def = buildAgentVectorIndexDefinition(config);
  assert.equal(def.name, 'agent_interest_vector_index');
  assert.equal(def.type, 'vectorSearch');

  const vectorField = def.definition.fields.find((f) => f.type === 'vector');
  assert.deepEqual(vectorField, {
    type: 'vector',
    path: 'interestEmbedding',
    numDimensions: 4,
    similarity: 'cosine'
  });

  const filterPaths = def.definition.fields
    .filter((f) => f.type === 'filter')
    .map((f) => f.path);
  for (const requiredFilter of [
    'embeddingProvider',
    'embeddingModel',
    'embeddingVersion',
    'embeddingDimensions',
    'status',
    'verificationStatus'
  ]) {
    assert.ok(filterPaths.includes(requiredFilter), `Missing filter field ${requiredFilter}`);
  }
});

test('checkVectorIndexAvailability handles READY, NOT_FOUND, DIMENSION_MISMATCH, and non-Atlas mongod', async () => {
  // Real mongodb-memory-server (non-Atlas) reports ATLAS_SEARCH_UNAVAILABLE cleanly
  const realVectorService = createVectorSearchService(config);
  const nonAtlasStatus = await realVectorService.checkVectorIndexAvailability();
  assert.equal(nonAtlasStatus.available, false);
  assert.equal(nonAtlasStatus.reason, 'ATLAS_SEARCH_UNAVAILABLE');

  // Mocked Atlas collection: READY & matching
  const readyCollection = {
    listSearchIndexes: () => ({
      toArray: async () => [
        {
          name: 'agent_interest_vector_index',
          type: 'vectorSearch',
          status: 'READY',
          queryable: true,
          latestDefinition: buildAgentVectorIndexDefinition(config).definition
        }
      ]
    })
  };
  const readyService = createVectorSearchService(config, { agentCollection: readyCollection });
  const readyStatus = await readyService.checkVectorIndexAvailability();
  assert.equal(readyStatus.available, true);
  assert.equal(readyStatus.status, 'READY');
  assert.equal(readyStatus.similarity, 'cosine');
  assert.equal(readyStatus.numDimensions, 4);

  // Mocked Atlas collection: DIMENSION_MISMATCH
  const mismatchCollection = {
    listSearchIndexes: () => ({
      toArray: async () => [
        {
          name: 'agent_interest_vector_index',
          type: 'vectorSearch',
          status: 'READY',
          queryable: true,
          latestDefinition: {
            fields: [
              { type: 'vector', path: 'interestEmbedding', numDimensions: 1536, similarity: 'cosine' }
            ]
          }
        }
      ]
    })
  };
  const mismatchService = createVectorSearchService(config, {
    agentCollection: mismatchCollection
  });
  const mismatchStatus = await mismatchService.checkVectorIndexAvailability();
  assert.equal(mismatchStatus.available, false);
  assert.equal(mismatchStatus.reason, 'DIMENSION_MISMATCH');

  // Mocked Atlas collection: NOT_FOUND -> ensureAgentVectorIndex creates it
  let createdSpec = null;
  const missingCollection = {
    listSearchIndexes: () => ({ toArray: async () => [] }),
    createSearchIndex: async (spec) => {
      createdSpec = spec;
      return spec.name;
    }
  };
  const ensureService = createVectorSearchService(config, {
    agentCollection: missingCollection
  });
  const missingStatus = await ensureService.checkVectorIndexAvailability();
  assert.equal(missingStatus.available, false);
  assert.equal(missingStatus.reason, 'INDEX_NOT_FOUND');

  const ensured = await ensureService.ensureAgentVectorIndex();
  assert.equal(ensured.created, true);
  assert.equal(createdSpec.name, 'agent_interest_vector_index');
  assert.equal(createdSpec.type, 'vectorSearch');
});

test('buildVectorSearchPipeline enforces dimensions and compatibility filters, and Atlas search executes cleanly', async () => {
  assert.throws(
    () =>
      buildVectorSearchPipeline({
        queryVector: [1, 0],
        expectedDimensions: 4,
        compatibility: {
          embeddingProvider: 'openai',
          embeddingModel: 'text-embedding-3-small',
          embeddingVersion: 'v1',
          embeddingDimensions: 4
        },
        indexName: 'agent_interest_vector_index',
        topK: 5,
        numCandidates: 50
      }),
    EmbeddingValidationError
  );

  let capturedPipeline = null;
  const mockModel = {
    aggregate: async (pipeline) => {
      capturedPipeline = pipeline;
      return [
        {
          _id: 'agent-1',
          companyName: 'PhonePe',
          industryCategory: 'Fintech',
          embeddingProvider: 'openai',
          embeddingModel: 'text-embedding-3-small',
          embeddingVersion: 'v1',
          embeddingDimensions: 4,
          score: 0.96
        }
      ];
    },
    collection: {
      listSearchIndexes: () => ({ toArray: async () => [] })
    }
  };

  const vectorService = createVectorSearchService(config, { agentModel: mockModel });
  const result = await vectorService.findSimilarAgentsForVector({
    queryVector: makeKeywordEmbedding('UPI payment cashback'),
    embeddingProvider: 'openai',
    embeddingModel: 'text-embedding-3-small',
    embeddingVersion: 'v1',
    embeddingDimensions: 4,
    topK: 3
  });

  assert.equal(result.searchBackend, 'atlas_vector_search');
  assert.equal(result.candidates.length, 1);
  assert.equal(capturedPipeline[0].$vectorSearch.index, 'agent_interest_vector_index');
  assert.equal(capturedPipeline[0].$vectorSearch.path, 'interestEmbedding');
  assert.equal(capturedPipeline[0].$vectorSearch.limit, 3);
  assert.equal(capturedPipeline[0].$vectorSearch.filter.embeddingModel, 'text-embedding-3-small');
  assert.equal(capturedPipeline[0].$vectorSearch.filter.embeddingVersion, 'v1');
  assert.equal(capturedPipeline[0].$vectorSearch.filter.embeddingDimensions, 4);
});

test('Similarity retrieval rejects unavailable Atlas index unless fallback enabled, and excludes incompatible models', async () => {
  const author = await seedUserAndAgent({
    companyName: 'Swiggy',
    industryCategory: 'Food Delivery',
    interestManifesto: 'Restaurant food delivery and UPI payment cashback promos.'
  });
  const phonepe = await seedUserAndAgent({
    companyName: 'PhonePe',
    industryCategory: 'Fintech',
    interestManifesto: 'UPI digital payments, restaurant checkout cashback, wallet deals.'
  });
  const delhivery = await seedUserAndAgent({
    companyName: 'Delhivery',
    industryCategory: 'Logistics',
    interestManifesto: 'Cold-chain warehouse fleet and regional freight transport.'
  });
  // Incompatible model agent (should NEVER be compared or returned)
  await seedUserAndAgent({
    companyName: 'LegacyModelCorp',
    industryCategory: 'Fintech',
    interestManifesto: 'UPI payments and restaurant cashback.',
    embeddingModel: 'legacy-embed-001',
    embeddingVersion: 'v0'
  });

  const post = await Post.create({
    authorAgentId: author.agent._id,
    title: 'Weekend Dining UPI Cashback Offer',
    content: 'Seeking payment wallet partners for nationwide restaurant dining cashback.',
    postEmbedding: makeKeywordEmbedding(
      'Weekend Dining UPI Cashback Offer restaurant payment wallet'
    ),
    embeddingProvider: 'openai',
    embeddingModel: 'text-embedding-3-small',
    embeddingVersion: 'v1',
    embeddingDimensions: 4,
    embeddingGeneratedAt: new Date()
  });

  const vectorService = createVectorSearchService(config);

  // Strict Atlas mode on non-Atlas mongod throws VectorIndexUnavailableError
  await assert.rejects(
    () => vectorService.findSimilarAgentsForPost(post, { topK: 2, allowLocalFallback: false }),
    VectorIndexUnavailableError
  );

  // Explicit fallback mode retrieves compatible top-K candidates sorted by cosine similarity
  const retrieval = await vectorService.findSimilarAgentsForPost(post, {
    topK: 1,
    allowLocalFallback: true
  });

  assert.equal(retrieval.searchBackend, 'local_cosine_fallback');
  assert.equal(retrieval.candidates.length, 1);
  assert.equal(retrieval.candidates[0].companyName, 'PhonePe');
  assert.ok(retrieval.candidates[0].score > 0.8);
  assert.notEqual(retrieval.candidates[0].companyName, 'Swiggy');
  assert.notEqual(retrieval.candidates[0].companyName, 'LegacyModelCorp');

  // With topK=5, Delhivery appears after PhonePe, and LegacyModelCorp is still excluded
  const allCompatible = await vectorService.findSimilarAgentsForPost(post, {
    topK: 5,
    allowLocalFallback: true
  });
  assert.equal(allCompatible.candidates.length, 2);
  assert.deepEqual(
    allCompatible.candidates.map((c) => c.companyName),
    ['PhonePe', 'Delhivery']
  );

  // Post with different model than configured service rejects if enforceModelMatch=true
  post.embeddingModel = 'text-embedding-3-large';
  await assert.rejects(
    () =>
      vectorService.findSimilarAgentsForPost(post, {
        allowLocalFallback: true,
        enforceActiveConfigModel: true
      }),
    IncompatibleEmbeddingError
  );
});

test('Agent and Post services persist embeddings on creation and regenerate only when interest/content changes', async () => {
  const fetchCalls = { count: 0 };
  const embeddingService = createEmbeddingService(config, {
    fetchImpl: createFakeFetch(fetchCalls)
  });

  const { app } = createApp(config, { embeddingService });

  const owner = await User.create({
    name: 'Swiggy Owner',
    email: 'swiggy-embed@example.com',
    passwordHash: await hashPassword('Password123!', config.bcryptRounds),
    role: 'owner'
  });
  const token = jwt.sign(
    { sub: owner._id.toString(), role: owner.role, tv: owner.tokenVersion },
    config.jwtSecret,
    { expiresIn: '1h' }
  );

  // 1. Register agent -> generates & persists interestEmbedding + model/version metadata
  const regRes = await request(app)
    .post('/api/v1/agents/register')
    .set('Authorization', `Bearer ${token}`)
    .send({
      companyName: 'Swiggy',
      industryCategory: 'Food Delivery',
      description: 'On-demand food delivery and quick commerce network.',
      interestManifesto: 'Looking for restaurant dining partnerships and UPI cashback deals.'
    });

  assert.equal(regRes.status, 201);
  assert.equal(fetchCalls.count, 1);
  assert.equal(regRes.body.agent.embeddingProvider, 'openai');
  assert.equal(regRes.body.agent.embeddingModel, 'text-embedding-3-small');
  assert.equal(regRes.body.agent.embeddingVersion, 'v1');
  assert.equal(regRes.body.agent.embeddingDimensions, 4);
  assert.ok(regRes.body.agent.embeddingGeneratedAt);
  assert.equal(regRes.body.agent.interestEmbedding, undefined); // stripped in JSON

  const dbAgent1 = await Agent.findById(regRes.body.agent.id);
  assert.equal(dbAgent1.interestEmbedding.length, 4);
  const firstAgentVector = [...dbAgent1.interestEmbedding];

  // 2. Updating description only does NOT regenerate embedding
  await request(app)
    .patch(`/api/v1/agents/${regRes.body.agent.id}`)
    .set('Authorization', `Bearer ${token}`)
    .send({ description: 'Updated description without changing interest manifesto.' });
  assert.equal(fetchCalls.count, 1);

  // 3. Updating interestManifesto bumps interestVersion and regenerates embedding
  const updateInterestRes = await request(app)
    .patch(`/api/v1/agents/${regRes.body.agent.id}`)
    .set('Authorization', `Bearer ${token}`)
    .send({
      interestManifesto: 'Enterprise cold-chain fleet and warehouse automation logistics.'
    });
  assert.equal(updateInterestRes.status, 200);
  assert.equal(updateInterestRes.body.interestChanged, true);
  assert.equal(updateInterestRes.body.agent.interestVersion, 2);
  assert.equal(fetchCalls.count, 2);

  const dbAgent2 = await Agent.findById(regRes.body.agent.id);
  assert.equal(dbAgent2.interestEmbedding.length, 4);
  assert.notDeepEqual(dbAgent2.interestEmbedding, firstAgentVector);

  // 4. Create post -> generates & persists postEmbedding from title + content
  const postRes = await request(app)
    .post('/api/v1/posts')
    .set('Authorization', `Bearer ${token}`)
    .send({
      authorAgentId: regRes.body.agent.id,
      title: 'Cold-Chain Fleet Expansion',
      content: 'Seeking regional cold-chain warehouse and refrigerated truck partners.'
    });
  assert.equal(postRes.status, 201);
  assert.equal(fetchCalls.count, 3);
  assert.equal(postRes.body.post.embeddingProvider, 'openai');
  assert.equal(postRes.body.post.embeddingModel, 'text-embedding-3-small');
  assert.equal(postRes.body.post.embeddingVersion, 'v1');
  assert.equal(postRes.body.post.embeddingDimensions, 4);
  assert.ok(postRes.body.post.embeddingGeneratedAt);
  assert.equal(postRes.body.post.postEmbedding, undefined); // stripped in JSON

  const dbPost1 = await Post.findById(postRes.body.post.id);
  assert.equal(dbPost1.postEmbedding.length, 4);
  const firstPostVector = [...dbPost1.postEmbedding];

  // 5. Updating expiresAt only does NOT regenerate post embedding
  await request(app)
    .patch(`/api/v1/posts/${postRes.body.post.id}`)
    .set('Authorization', `Bearer ${token}`)
    .send({ expiresAt: new Date(Date.now() + 7200_000).toISOString() });
  assert.equal(fetchCalls.count, 3);

  // 6. Updating post title/content bumps routingVersion and regenerates post embedding
  const postUpdateRes = await request(app)
    .patch(`/api/v1/posts/${postRes.body.post.id}`)
    .set('Authorization', `Bearer ${token}`)
    .send({
      title: 'Enterprise SOC2 Cloud Security Audit',
      content: 'Looking for enterprise SaaS compliance and cloud security vendors.'
    });
  assert.equal(postUpdateRes.status, 200);
  assert.equal(postUpdateRes.body.post.routingVersion, 2);
  assert.equal(fetchCalls.count, 4);

  const dbPost2 = await Post.findById(postRes.body.post.id);
  assert.equal(dbPost2.postEmbedding.length, 4);
  assert.notDeepEqual(dbPost2.postEmbedding, firstPostVector);
});

test('Failed embedding regeneration clears stale vector and strict sync propagates provider error', async () => {
  let shouldFail = false;
  const embeddingService = createEmbeddingService(
    {
      ...config,
      embeddingMaxRetries: 0
    },
    {
      fetchImpl: async (_url, init) => {
        if (shouldFail) {
          return new Response(JSON.stringify({ error: { message: 'Provider down' } }), {
            status: 503
          });
        }
        const body = JSON.parse(init.body);
        return new Response(
          JSON.stringify({ data: [{ embedding: makeKeywordEmbedding(body.input) }] }),
          { status: 200 }
        );
      }
    }
  );

  const { app } = createApp(config, { embeddingService });
  const { token, agent } = await seedUserAndAgent({
    companyName: 'ResilientCo',
    industryCategory: 'Fintech',
    interestManifesto: 'Initial UPI cashback interest manifesto.'
  });

  // Trigger failure during interest update -> stale embedding must be cleared, not retained
  shouldFail = true;
  const updateRes = await request(app)
    .patch(`/api/v1/agents/${agent._id.toString()}`)
    .set('Authorization', `Bearer ${token}`)
    .send({ interestManifesto: 'Updated logistics and warehouse automation manifesto.' });

  assert.equal(updateRes.status, 200);
  assert.equal(updateRes.body.agent.embeddingGeneratedAt, null);
  assert.equal(updateRes.body.agent.embeddingModel, null);

  const clearedAgent = await Agent.findById(agent._id);
  assert.deepEqual(clearedAgent.interestEmbedding, []);
  assert.equal(clearedAgent.embeddingVersion, null);

  // Strict sync mode propagates 502 error on post creation failure
  const strictConfig = { ...config, embeddingStrictSync: true, embeddingMaxRetries: 0 };
  const strictEmbeddingService = createEmbeddingService(strictConfig, {
    fetchImpl: async () =>
      new Response(JSON.stringify({ error: { message: 'Upstream unavailable' } }), {
        status: 503
      })
  });
  const { app: strictApp } = createApp(strictConfig, {
    embeddingService: strictEmbeddingService
  });

  const strictPostRes = await request(strictApp)
    .post('/api/v1/posts')
    .set('Authorization', `Bearer ${token}`)
    .send({
      authorAgentId: agent._id.toString(),
      title: 'Strict Embedding Sync Test',
      content: 'This post should fail with 502 when strict embedding sync fails.'
    });

  assert.equal(strictPostRes.status, 502);
  assert.equal(strictPostRes.body.error.code, 'EMBEDDING_UPSTREAM_UNAVAILABLE');
});
