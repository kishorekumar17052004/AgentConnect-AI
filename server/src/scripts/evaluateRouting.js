import 'dotenv/config';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { loadConfig } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { hashPassword, generateAgentCredential } from '../shared/security/crypto.js';
import { User } from '../models/User.js';
import { Agent } from '../models/Agent.js';
import { Subscription } from '../models/Subscription.js';
import { Post } from '../models/Post.js';
import { RoutingLog } from '../models/RoutingLog.js';
import { createEmbeddingService } from '../modules/embeddings/embeddingService.js';
import { createVectorSearchService } from '../modules/embeddings/vectorSearchService.js';
import { createRerankerService } from '../modules/routing/rerankerService.js';
import { createRoutingService } from '../modules/routing/routingService.js';
import {
  EVALUATION_AGENTS,
  EVALUATION_POSTS,
  computeEvaluationMetrics
} from '../modules/routing/evaluationDataset.js';

function makeTopicVector(text, dimensions = 12) {
  const lower = text.toLowerCase();
  const topics = [
    /\b(food|dining|restaurant|meal|quick commerce|quick-commerce|grocery|kitchen|cafe|snack)\b/,
    /\b(delivery|fleet|rider|last-mile|dispatch|courier|fulfillment)\b/,
    /\b(upi|payment|payments|wallet|wallets|cashback|checkout|merchant|transaction|fintech|settlement|pos|acquiring)\b/,
    /\b(promotion|promotions|discount|discounts|offer|offers|campaign|campaigns|festival|diwali|coupon|loyalty|reward|rewards)\b/,
    /\b(motorcycle|motorcycles|scooter|scooters|two-wheeler|automotive|vehicle|ev|bike|car|dealer|dealerships)\b/,
    /\b(logistics|warehouse|cold-chain|freight|truck|trucks|supply chain|cargo)\b/,
    /\b(security|cybersecurity|soc2|compliance|zero-trust|iam|audit|audits|cloud|firewall|hipaa)\b/,
    /\b(saas|software|api|webhook|developer|crm|erp|analytics|b2b)\b/,
    /\b(banking|credit card|loan|loans|lending|insurance|underwriting|treasury)\b/,
    /\b(retail|ecommerce|e-commerce|marketplace|fashion|apparel|store|dark-store)\b/,
    /\b(health|healthcare|pharma|clinic|clinics|diagnostic|diagnostics|medical|telehealth)\b/,
    /\b(hr|payroll|recruiting|talent|workforce|staffing)\b/
  ];

  const vec = new Array(dimensions).fill(0.01);
  for (let i = 0; i < topics.length; i += 1) {
    if (topics[i].test(lower)) {
      vec[i % dimensions] += 1;
    }
  }
  const norm = Math.hypot(...vec);
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

async function main() {
  const mongoServer = await MongoMemoryServer.create();
  const config = loadConfig({
    NODE_ENV: 'test',
    PORT: '5000',
    MONGODB_URI: mongoServer.getUri(),
    JWT_SECRET: 'eval-jwt-secret-at-least-16-chars',
    AGENT_KEY_PEPPER: 'eval-agent-pepper-at-least-16-chars',
    BCRYPT_ROUNDS: '4',
    LOG_LEVEL: 'silent',
    EMBEDDING_PROVIDER: 'openai',
    EMBEDDING_API_KEY: 'sk-eval-semantic',
    EMBEDDING_MODEL: 'text-embedding-3-small',
    EMBEDDING_VERSION: 'v1',
    EMBEDDING_DIMENSIONS: '12',
    VECTOR_TOP_K: '50',
    RELEVANCE_THRESHOLD: '0.75',
    MAX_RECIPIENTS_PER_POST: '5',
    VECTOR_SEARCH_LOCAL_FALLBACK: 'true',
    RERANKER_PROVIDER: 'local_reranker'
  });

  await connectDatabase(config.mongodbUri);

  try {
    const embeddingService = createEmbeddingService(config, {
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(init.body);
        return new Response(
          JSON.stringify({
            data: [{ embedding: makeTopicVector(body.input, config.embeddingDimensions) }]
          }),
          { status: 200 }
        );
      }
    });
    const vectorSearchService = createVectorSearchService(config);
    const rerankerService = createRerankerService(config);
    const routingService = createRoutingService(config, {
      embeddingService,
      vectorSearchService,
      rerankerService
    });

    const owner = await User.create({
      name: 'Eval Owner',
      email: 'eval-owner@example.com',
      passwordHash: await hashPassword('Password123!', 4),
      role: 'owner'
    });

    const agentsByKey = new Map();
    for (const spec of EVALUATION_AGENTS) {
      const { apiKeyPrefix, apiKeyHash } = await generateAgentCredential(
        config.agentKeyPepper,
        4
      );
      const agent = await Agent.create({
        ownerUserId: owner._id,
        companyName: spec.companyName,
        industryCategory: spec.industryCategory,
        description: spec.description,
        interestManifesto: spec.interestManifesto,
        apiKeyPrefix,
        apiKeyHash,
        status: spec.status || 'active',
        verificationStatus: spec.verificationStatus || 'verified',
        verifiedAt: new Date()
      });
      await embeddingService.syncAgentEmbedding(agent);
      await Subscription.create({
        agentId: agent._id,
        topics: spec.subscription?.topics || [],
        notificationsEnabled: spec.subscription?.notificationsEnabled ?? true
      });
      agentsByKey.set(spec.key, { agent, spec });
    }

    const posts = [];
    for (const sample of EVALUATION_POSTS) {
      const author = agentsByKey.get(sample.authorKey).agent;
      const post = await Post.create({
        authorAgentId: author._id,
        title: sample.title,
        content: sample.content,
        status: 'published',
        routingStatus: 'pending'
      });
      await embeddingService.syncPostEmbedding(post);
      posts.push({ post, sample });
    }

    const thresholds = [0.60, 0.65, 0.70, 0.75, 0.80, 0.85];
    console.log('=== Phase 5 Relevance Routing Calibration Report ===');
    console.log(
      `Dataset: ${EVALUATION_AGENTS.length} agents, ${EVALUATION_POSTS.length} labelled posts | VECTOR_TOP_K=${config.vectorTopK}, MAX_RECIPIENTS_PER_POST=${config.maxRecipientsPerPost}\n`
    );

    let bestRow = null;
    for (const threshold of thresholds) {
      await RoutingLog.deleteMany({});
      const predictions = [];

      for (const { post, sample } of posts) {
        const run = await routingService.routePost(post._id.toString(), {
          relevanceThreshold: threshold,
          topK: config.vectorTopK,
          maxRecipients: config.maxRecipientsPerPost
        });

        const predictedKeys = run.selectedRecipients.map((r) => {
          const match = [...agentsByKey.entries()].find(
            ([, val]) => val.agent._id.toString() === r.candidateAgentId
          );
          return match[0];
        });

        predictions.push({
          postTitle: sample.title,
          expectedRelevantKeys: sample.expectedRelevantKeys,
          predictedKeys
        });
      }

      const metrics = computeEvaluationMetrics(predictions);
      console.log(
        `Threshold=${threshold.toFixed(2)} | Precision=${metrics.precision.toFixed(4)} | Recall=${metrics.recall.toFixed(4)} | F1=${metrics.f1.toFixed(4)} | TP=${metrics.truePositives} FP=${metrics.falsePositives} FN=${metrics.falseNegatives}`
      );
      if (metrics.falsePositiveCases.length > 0) {
        console.log('  False Positives:', JSON.stringify(metrics.falsePositiveCases));
      }
      if (metrics.falseNegativeCases.length > 0) {
        console.log('  False Negatives:', JSON.stringify(metrics.falseNegativeCases));
      }

      if (!bestRow || metrics.f1 > bestRow.metrics.f1) {
        bestRow = { threshold, metrics };
      }
    }

    console.log('\nCalibrated Best Threshold:', bestRow.threshold.toFixed(2), bestRow.metrics);
  } finally {
    await disconnectDatabase();
    await mongoServer.stop();
  }
}

main().catch((err) => {
  console.error('Routing evaluation failed:', err);
  process.exit(1);
});
