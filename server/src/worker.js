import 'dotenv/config';
import { loadConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { createLogger } from './shared/logger.js';
import { createEmbeddingService } from './modules/embeddings/embeddingService.js';
import { createVectorSearchService } from './modules/embeddings/vectorSearchService.js';
import { createRerankerService } from './modules/routing/rerankerService.js';
import { createRoutingService } from './modules/routing/routingService.js';
import { createRoutingQueue } from './modules/routing/routingQueue.js';
import { createNotificationQueue } from './modules/notifications/notificationQueue.js';
import { createWebhookDeliveryService } from './modules/notifications/webhookDeliveryService.js';
import { createNotificationService } from './modules/notifications/notificationService.js';
import { createSettingsService } from './modules/trust/settingsService.js';

async function startWorker() {
  const config = loadConfig(process.env);
  const logger = createLogger({ level: config.logLevel, nodeEnv: config.nodeEnv });

  if (!config.useRedisQueue || !config.redisUrl) {
    throw new Error(
      'REDIS_URL and USE_REDIS_QUEUE=true are required to run standalone BullMQ worker'
    );
  }

  await connectDatabase(config.mongodbUri, logger);

  const notificationQueue = createNotificationQueue(config, { logger });
  const webhookDeliveryService = createWebhookDeliveryService(config);
  const notificationService = createNotificationService(config, {
    queue: notificationQueue,
    webhookDeliveryService,
    logger
  });

  const embeddingService = createEmbeddingService(config, { logger });
  const vectorSearchService = createVectorSearchService(config, { logger });
  const rerankerService = createRerankerService(config, { logger });
  const settingsService = createSettingsService(config);
  const routingService = createRoutingService(config, {
    logger,
    embeddingService,
    vectorSearchService,
    rerankerService,
    notificationService,
    settingsService
  });

  const routingQueue = createRoutingQueue(config, { logger });
  routingQueue.startWorker(async (job) => {
    if (job?.data?.routingJobRequestId) {
      return routingService.processRoutingJob(job.data.routingJobRequestId);
    }
    return { skipped: true, reason: 'missing_routing_job_request_id' };
  });

  logger.info(
    {
      routingQueueBackend: routingQueue.backend,
      notificationQueueBackend: notificationQueue.backend
    },
    'AgentConnect BullMQ routing & notification worker started'
  );

  const shutdown = async (signal) => {
    logger.info({ signal }, 'Shutting down BullMQ worker');
    await routingQueue.close();
    await notificationQueue.close();
    await disconnectDatabase(logger);
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startWorker().catch((err) => {
  console.error('Failed to start background worker:', err.message);
  process.exit(1);
});
