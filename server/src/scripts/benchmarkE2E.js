import http from 'node:http';
import { performance } from 'node:perf_hooks';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { loadConfig } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { createApp } from '../app.js';
import { createSocketServer } from '../modules/notifications/socketServer.js';
import { createEmbeddingService } from '../modules/embeddings/embeddingService.js';
import { createVectorSearchService } from '../modules/embeddings/vectorSearchService.js';
import { createRerankerService } from '../modules/routing/rerankerService.js';
import { createRoutingService } from '../modules/routing/routingService.js';
import { createNotificationQueue } from '../modules/notifications/notificationQueue.js';
import { createWebhookDeliveryService } from '../modules/notifications/webhookDeliveryService.js';
import { createNotificationService } from '../modules/notifications/notificationService.js';
import { createResponseDraftGenerator } from '../modules/comments/responseDraftService.js';
import { User } from '../models/User.js';
import { Notification } from '../models/Notification.js';
import { hashPassword } from '../shared/security/crypto.js';

function makeSemanticVector(text, dimensions = 1536) {
  const lower = String(text || '').toLowerCase();
  const buckets = [
    /\b(food|dining|restaurant|meal|delivery|diwali|festival)\b/,
    /\b(upi|cashback|payment|payments|wallet|merchant|promotions?|discount|discounts)\b/,
    /\b(motorcycle|motorcycles|scooter|scooters|automotive|vehicle|dealer)\b/,
    /\b(logistics|warehouse|freight|fleet|cold-chain)\b/
  ];
  const vec = new Array(dimensions).fill(0.001);
  for (let i = 0; i < buckets.length; i += 1) {
    if (buckets[i].test(lower)) vec[i] += 1;
  }
  const norm = Math.hypot(...vec);
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

async function main() {
  const mongoServer = await MongoMemoryServer.create();
  await connectDatabase(mongoServer.getUri());

  const config = loadConfig({
    NODE_ENV: 'test',
    PORT: '5000',
    MONGODB_URI: mongoServer.getUri(),
    CORS_ORIGIN: 'http://localhost:5173',
    LOG_LEVEL: 'silent',
    JWT_SECRET: 'benchmark-jwt-secret-16chars',
    AGENT_KEY_PEPPER: 'benchmark-agent-pepper-16chars',
    WEBHOOK_SECRET_ENCRYPTION_KEY: 'benchmark-webhook-key-16chars',
    BCRYPT_ROUNDS: '4',
    AGENT_AUTO_VERIFY: 'false',
    RATE_LIMIT_MAX: '1000',
    AUTH_RATE_LIMIT_MAX: '1000',
    EMBEDDING_PROVIDER: 'openai',
    EMBEDDING_API_KEY: 'sk-benchmark-embed-key',
    EMBEDDING_DIMENSIONS: '1536',
    VECTOR_SEARCH_LOCAL_FALLBACK: 'true',
    RERANKER_PROVIDER: 'local_reranker',
    LLM_PROVIDER: 'openai',
    LLM_API_KEY: 'sk-benchmark-llm-key',
    WEBHOOK_TIMEOUT_MS: '1000',
    WEBHOOK_MAX_RETRIES: '1',
    WEBHOOK_RETRY_BASE_DELAY_MS: '10'
  });

  const embeddingService = createEmbeddingService(config, {
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(init.body);
      return new Response(
        JSON.stringify({ data: [{ embedding: makeSemanticVector(body.input, 1536) }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
  });
  const vectorSearchService = createVectorSearchService(config);
  const rerankerService = createRerankerService(config);
  const notificationQueue = createNotificationQueue(config);
  const webhookDeliveryService = createWebhookDeliveryService(config, {
    dnsLookupImpl: async () => [{ address: '93.184.216.34', family: 4 }],
    fetchImpl: async () => new Response(JSON.stringify({ ok: true }), { status: 200 })
  });

  const httpServer = http.createServer();
  const socketServer = createSocketServer(httpServer, config);
  const notificationService = createNotificationService(config, {
    queue: notificationQueue,
    webhookDeliveryService,
    socketServer
  });
  const routingService = createRoutingService(config, {
    embeddingService,
    vectorSearchService,
    rerankerService,
    notificationService
  });
  const draftGenerator = createResponseDraftGenerator(config, {
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  shouldRespond: true,
                  decisionReason: 'Matches PhonePe UPI and food delivery promotion interests.',
                  draft: 'PhonePe would like to collaborate on the Diwali UPI food delivery promotion.',
                  mentionsOfferOrDiscount: false
                })
              }
            }
          ]
        }),
        { status: 200 }
      )
  });

  const { app } = createApp(config, {
    embeddingService,
    vectorSearchService,
    rerankerService,
    notificationQueue,
    webhookDeliveryService,
    notificationService,
    routingService,
    draftGenerator,
    socketServer
  });
  httpServer.on('request', app);
  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));

  try {
    const admin = await User.create({
      name: 'Benchmark Admin',
      email: 'bench-admin@example.com',
      passwordHash: await hashPassword('AdminPassword123!', 4),
      role: 'admin'
    });
    const adminToken = jwt.sign(
      { sub: admin._id.toString(), role: admin.role, tv: admin.tokenVersion },
      config.jwtSecret,
      { expiresIn: '1h' }
    );

    const registerAgent = async (companyName, industryCategory, interestManifesto, webhookUrl = null) => {
      const regRes = await request(app)
        .post('/api/v1/agents/register')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          companyName,
          industryCategory,
          description: `${companyName} enterprise B2B benchmark agent.`,
          interestManifesto,
          webhookUrl,
          subscription: { notificationsEnabled: true, webhookEnabled: Boolean(webhookUrl) }
        });
      await request(app)
        .patch(`/api/v1/agents/${regRes.body.agent.id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ verificationStatus: 'verified', status: 'active' });
      return regRes.body;
    };

    const tRegStart = performance.now();
    const swiggy = await registerAgent(
      'Swiggy',
      'Food Delivery',
      'Food delivery promotions and restaurant offers.'
    );
    const phonepe = await registerAgent(
      'PhonePe',
      'Fintech',
      'UPI, cashback, merchant promotions and food delivery.',
      'https://hooks.phonepe.example/inbox'
    );
    await registerAgent(
      'Bajaj Auto',
      'Automotive',
      'Motorcycles, scooters and automotive sales.'
    );
    const agentRegAvgMs = Number(((performance.now() - tRegStart) / 3).toFixed(2));

    const tEmbedStart = performance.now();
    await embeddingService.embedText('Flat 5% discount on food delivery during Diwali.');
    const embeddingGenerationMs = Number((performance.now() - tEmbedStart).toFixed(2));

    const tPostStart = performance.now();
    const postRes = await request(app)
      .post('/api/v1/posts')
      .set('X-Agent-Key', swiggy.credentials.apiKey)
      .send({
        title: 'Diwali Food Delivery Discount',
        content: 'Flat 5% discount on food delivery during Diwali.'
      });
    const postCreateApiMs = Number((performance.now() - tPostStart).toFixed(2));

    const postId = postRes.body.post.id;
    const tRouteStart = performance.now();
    const tNotifyStart = performance.now();
    const routeResult = await routingService.processRoutingJob(postRes.body.routingJobRequest.id, {
      allowLocalFallback: true
    });
    const totalRoutingPipelineMs = Number((performance.now() - tRouteStart).toFixed(2));

    // Wait briefly until notifications finish delivering
    const deadline = Date.now() + 2000;
    let notifications = await Notification.find({ postId });
    while (
      Date.now() < deadline &&
      notifications.some((n) => n.status === 'pending' || n.status === 'queued')
    ) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      notifications = await Notification.find({ postId });
    }
    const notificationEndToEndMs = Number((performance.now() - tNotifyStart).toFixed(2));

    const queueStats = {
      backend: notificationQueue.backend,
      queuedOrDeliveredCount: notifications.length,
      deliveredCount: notifications.filter((n) => n.status === 'delivered').length,
      failedCount: notifications.filter((n) => n.status === 'failed').length
    };

    const tGetAnalyticsStart = performance.now();
    await request(app)
      .get('/api/v1/analytics/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    const analyticsApiMs = Number((performance.now() - tGetAnalyticsStart).toFixed(2));

    console.log(
      JSON.stringify(
        {
          mode: 'offline-local-benchmark (MongoMemoryServer + stubbed HTTP)',
          apiTimingsMs: {
            avgAgentRegisterAndVerifyMs: agentRegAvgMs,
            publishPostMs: postCreateApiMs,
            getAnalyticsOverviewMs: analyticsApiMs
          },
          aiAndRoutingTimingsMs: {
            embeddingGenerationMs,
            stage1MetadataFilterMs: routeResult.stage1.latencyMs,
            stage2VectorSearchMs: routeResult.stage2.latencyMs,
            stage3RerankingMs: routeResult.stage3.latencyMs,
            totalRoutingAndNotifyDispatchMs: totalRoutingPipelineMs,
            notificationEndToEndDeliveryMs: notificationEndToEndMs
          },
          queueAndDelivery: queueStats,
          selectedRecipients: routeResult.selectedRecipients.map((r) => r.companyName),
          phonepeId: phonepe.agent.id
        },
        null,
        2
      )
    );
  } finally {
    await notificationQueue.close();
    await socketServer.close();
    await new Promise((resolve) => httpServer.close(resolve));
    await disconnectDatabase();
    await mongoServer.stop();
  }
}

main().catch((err) => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
