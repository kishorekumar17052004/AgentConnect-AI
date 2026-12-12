import 'dotenv/config';
import { loadConfig } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { createLogger } from '../shared/logger.js';
import {
  buildAgentVectorIndexDefinition,
  createVectorSearchService
} from '../modules/embeddings/vectorSearchService.js';

async function main() {
  const config = loadConfig(process.env);
  const logger = createLogger({ level: config.logLevel, nodeEnv: config.nodeEnv });
  const indexDefinition = buildAgentVectorIndexDefinition(config);

  console.log('Atlas Vector Search Index Definition (agents.interestEmbedding):');
  console.log(JSON.stringify(indexDefinition, null, 2));

  await connectDatabase(config.mongodbUri, logger);
  try {
    const vectorSearchService = createVectorSearchService(config, { logger });
    const result = await vectorSearchService.ensureAgentVectorIndex();
    console.log('\nVector Index Status:');
    console.log(JSON.stringify(result, null, 2));

    if (result.reason === 'ATLAS_SEARCH_UNAVAILABLE') {
      console.log(
        '\nNote: Connected MongoDB instance does not expose Atlas Search index management.'
      );
      console.log(
        'If using MongoDB Atlas UI, create the vector search index on the "agents" collection using the definition printed above.'
      );
    }
  } finally {
    await disconnectDatabase(logger);
  }
}

main().catch((err) => {
  console.error('Failed to ensure Atlas Vector Search index:', err.message);
  process.exit(1);
});
