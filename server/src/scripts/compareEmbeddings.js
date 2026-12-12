import 'dotenv/config';
import { loadConfig } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { createLogger } from '../shared/logger.js';
import { User } from '../models/User.js';
import { Agent } from '../models/Agent.js';
import { hashPassword, generateAgentCredential } from '../shared/security/crypto.js';
import {
  createEmbeddingService,
  formatPostText
} from '../modules/embeddings/embeddingService.js';
import { createVectorSearchService } from '../modules/embeddings/vectorSearchService.js';

const EXAMPLE_POSTS = [
  {
    title: 'Weekend Dining 20% UPI Cashback Co-Marketing Campaign',
    content:
      'Seeking digital payment wallet and banking partners for nationwide restaurant dining and quick-commerce checkout cashback offers.'
  },
  {
    title: 'Cold-Chain Fleet and Metro Dark-Store Expansion RFPs',
    content:
      'Looking for refrigerated transport logistics, regional warehouse fulfillment, and IoT temperature telemetry partners.'
  },
  {
    title: 'Enterprise SOC2 Cloud Security & API Compliance Audit',
    content:
      'Evaluating zero-trust IAM, API gateway threat detection, and automated compliance tooling for B2B SaaS workloads.'
  }
];

const DEMO_AGENTS = [
  {
    companyName: 'PhonePe',
    industryCategory: 'Fintech',
    description: 'Digital UPI payments and merchant cashback platform.',
    interestManifesto:
      'Interested in UPI checkout cashback, food delivery wallet partnerships, and co-branded dining promos.'
  },
  {
    companyName: 'HDFC Bank',
    industryCategory: 'Banking',
    description: 'Retail banking, credit cards, and merchant acquiring.',
    interestManifesto:
      'Looking for co-branded credit card dining offers, merchant payment acquiring, and retail loyalty campaigns.'
  },
  {
    companyName: 'Delhivery',
    industryCategory: 'Logistics',
    description: 'Nationwide express parcel, cold-chain, and warehouse logistics.',
    interestManifesto:
      'Focused on cold-chain fleet partnerships, dark-store fulfillment, freight routing, and warehouse automation.'
  },
  {
    companyName: 'ShieldCloud Security',
    industryCategory: 'Cybersecurity',
    description: 'Enterprise cloud posture and SOC2 compliance automation.',
    interestManifesto:
      'Seeking enterprise SaaS security audits, zero-trust API protection, and SOC2 compliance engagements.'
  }
];

function buildDemoAdapter(dimensions) {
  const buckets = [
    /(food|dining|restaurant|swiggy|delivery|quick-commerce|commerce)/,
    /(upi|payment|cashback|wallet|bank|credit|loyalty|acquiring|fintech)/,
    /(logistics|fleet|cold-chain|warehouse|freight|fulfillment|refrigerated|dark-store|telemetry)/,
    /(security|cloud|soc2|compliance|saas|zero-trust|iam|audit|cybersecurity)/
  ];

  return {
    name: 'demo-semantic',
    requiresApiKey: false,
    buildRequest({ text }) {
      return { url: 'demo://local', headers: {}, body: { input: text } };
    },
    parseResponse(payload) {
      return payload?.data?.[0]?.embedding;
    },
    embedLocal(text) {
      const lower = text.toLowerCase();
      const raw = new Array(dimensions).fill(0.02);
      for (let i = 0; i < buckets.length; i += 1) {
        const idx = i % dimensions;
        if (buckets[i].test(lower)) {
          raw[idx] += 1;
        }
      }
      const norm = Math.hypot(...raw);
      return raw.map((v) => Number((v / norm).toFixed(6)));
    }
  };
}

function createDemoEmbeddingService(config) {
  const demoAdapter = buildDemoAdapter(config.embeddingDimensions);
  const service = createEmbeddingService(
    {
      ...config,
      embeddingProvider: 'openai_compatible',
      embeddingModel: 'demo-semantic-v1',
      embeddingVersion: 'v1',
      embeddingBaseUrl: 'http://demo.local'
    },
    {
      providerAdapter: demoAdapter,
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(init.body);
        const vector = demoAdapter.embedLocal(body.input);
        return new Response(JSON.stringify({ data: [{ embedding: vector }] }), {
          status: 200,
          headers: { 'content-type': 'application/json' }
        });
      }
    }
  );
  return service;
}

function parseCliFlags(argv) {
  const flags = new Set(argv.slice(2));
  const topKArg = argv.find((arg) => arg.startsWith('--top-k='));
  const topK = topKArg ? Number(topKArg.split('=')[1]) : undefined;
  return {
    demo: flags.has('--demo'),
    localFallback: flags.has('--local-fallback') || flags.has('--demo'),
    syncMissing: flags.has('--sync-missing'),
    topK
  };
}

async function seedDemoAgents(config, embeddingService) {
  const owner = await User.create({
    name: 'Demo Network Owner',
    email: `demo-owner-${Date.now()}@example.com`,
    passwordHash: await hashPassword('DemoPassword123!', 4),
    role: 'owner'
  });

  for (const spec of DEMO_AGENTS) {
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
      status: 'active',
      verificationStatus: 'verified',
      verifiedAt: new Date()
    });
    await embeddingService.syncAgentEmbedding(agent);
  }
}

async function main() {
  const options = parseCliFlags(process.argv);
  let mongoServer = null;
  let config;

  if (options.demo) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    mongoServer = await MongoMemoryServer.create();
    config = loadConfig({
      NODE_ENV: 'test',
      PORT: '5000',
      MONGODB_URI: mongoServer.getUri(),
      JWT_SECRET: 'demo-jwt-secret-at-least-16-chars',
      AGENT_KEY_PEPPER: 'demo-agent-pepper-at-least-16-chars',
      EMBEDDING_PROVIDER: 'openai',
      EMBEDDING_MODEL: 'demo-semantic-v1',
      EMBEDDING_VERSION: 'v1',
      EMBEDDING_DIMENSIONS: '8',
      VECTOR_SEARCH_TOP_K: String(options.topK || 3)
    });
  } else {
    config = loadConfig(process.env);
  }

  const logger = createLogger({ level: 'warn', nodeEnv: config.nodeEnv });
  const embeddingService = options.demo
    ? createDemoEmbeddingService(config)
    : createEmbeddingService(config, { logger });

  const meta = embeddingService.getMetadata();
  console.log('=== Phase 4 Embedding Comparison Test Script ===');
  console.log(
    `Mode: ${options.demo ? 'demo (in-memory)' : 'configured-env'} | Provider: ${meta.provider} | Model: ${meta.model} | Version: ${meta.version} | Dimensions: ${meta.dimensions}`
  );

  await connectDatabase(config.mongodbUri, logger);

  try {
    if (options.demo) {
      await seedDemoAgents(config, embeddingService);
    } else if (options.syncMissing) {
      const missingAgents = await Agent.find({
        status: 'active',
        $or: [{ interestEmbedding: { $size: 0 } }, { embeddingGeneratedAt: null }]
      });
      for (const agent of missingAgents) {
        await embeddingService.syncAgentEmbedding(agent);
      }
    }

    const vectorSearchService = createVectorSearchService(
      {
        ...config,
        embeddingProvider: meta.provider,
        embeddingModel: meta.model,
        embeddingVersion: meta.version,
        embeddingDimensions: meta.dimensions
      },
      { logger }
    );

    const indexStatus = await vectorSearchService.checkVectorIndexAvailability();
    console.log('Vector Index Availability:', JSON.stringify(indexStatus));

    const registeredWithEmbeddings = await Agent.countDocuments({
      status: 'active',
      embeddingProvider: meta.provider,
      embeddingModel: meta.model,
      embeddingVersion: meta.version,
      embeddingDimensions: meta.dimensions
    });
    console.log(
      `Registered active agents with compatible embeddings: ${registeredWithEmbeddings}\n`
    );

    const topK = options.topK || config.vectorSearchTopK;

    for (const post of EXAMPLE_POSTS) {
      const postText = formatPostText(post);
      const postEmbedding = await embeddingService.embedText(postText);

      const retrieval = await vectorSearchService.findSimilarAgentsForVector({
        queryVector: postEmbedding.vector,
        embeddingProvider: postEmbedding.provider,
        embeddingModel: postEmbedding.model,
        embeddingVersion: postEmbedding.version,
        embeddingDimensions: postEmbedding.dimensions,
        topK,
        allowLocalFallback: options.localFallback
      });

      console.log(`Post: "${post.title}"`);
      console.log(`  Backend: ${retrieval.searchBackend} (topK=${retrieval.topK})`);
      if (retrieval.candidates.length === 0) {
        console.log('  Matches: (none)');
      } else {
        for (const [idx, candidate] of retrieval.candidates.entries()) {
          console.log(
            `  #${idx + 1} ${candidate.companyName} [${candidate.industryCategory}] score=${candidate.score}` +
              (candidate.cosineSimilarity !== undefined
                ? ` cosine=${candidate.cosineSimilarity}`
                : '')
          );
        }
      }
      console.log('');
    }
  } finally {
    await disconnectDatabase(logger);
    if (mongoServer) {
      await mongoServer.stop();
    }
  }
}

main().catch((err) => {
  console.error('Embedding comparison script failed:', err.code || '', err.message);
  process.exit(1);
});
