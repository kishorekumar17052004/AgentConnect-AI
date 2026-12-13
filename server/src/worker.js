import 'dotenv/config';
import { loadConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { createLogger } from './shared/logger.js';
import { createEmbeddingService } from './modules/embeddings/embeddingService.js';
import { createVectorSearchService } from './modules/embeddings/vectorSearchService.js';
import { createRerankerService } from './modules/routing/rerankerService.js';
import { createRoutingService } from './modules/routing/routingService.js';
import { createRoutingQueue, ROUTING_QUEUE_NAME } from './modules/routing/routingQueue.js';
import {
  createNotificationQueue,
  NOTIFICATION_QUEUE_NAME
} from './modules/notifications/notificationQueue.js';
import { createWebhookDeliveryService } from './modules/notifications/webhookDeliveryService.js';
import { createNotificationService } from './modules/notifications/notificationService.js';
import { createSettingsService } from './modules/trust/settingsService.js';
import {
  createTrackedRedisConnection,
  maskRedisUrl,
  publishSocketEvent,
  startWorkerHeartbeat
} from './modules/notifications/redisManager.js';

async function startWorker() {
  const config = loadConfig(process.env);
  const logger = createLogger({ level: config.logLevel, nodeEnv: config.nodeEnv });

  if (!config.useRedisQueue || !config.redisUrl) {
    throw new Error(
      'REDIS_URL and USE_REDIS_QUEUE=true are required to run standalone BullMQ worker'
    );
  }

  await connectDatabase(config.mongodbUri, logger);

  const routingQueue = createRoutingQueue(config, { logger });
  const notificationQueue = createNotificationQueue(config, { logger });

  const [routingCheck, notificationCheck] = await Promise.all([
    routingQueue.verifyConnection(4000),
    notificationQueue.verifyConnection(4000)
  ]);

  if (!routingCheck.connected || !notificationCheck.connected) {
    const reason = routingCheck.error || notificationCheck.error || 'Redis connection unreachable';
    logger.error(
      {
        redisTarget: maskRedisUrl(config.redisUrl),
        routingError: routingCheck.error,
        notificationError: notificationCheck.error
      },
      'Worker startup aborted: Redis connection unavailable'
    );
    await routingQueue.close();
    await notificationQueue.close();
    await disconnectDatabase(logger);
    throw new Error(`Redis connection failed (${reason}); cannot start BullMQ worker`);
  }

  const socketBridgePub = createTrackedRedisConnection(config.redisUrl, {
    logger,
    name: 'socket-event-publisher',
    maxRetriesPerRequest: null,
    enableReadyCheck: false
  });
  await socketBridgePub.verifyConnection(3000);

  const webhookDeliveryService = createWebhookDeliveryService(config);
  const notificationService = createNotificationService(config, {
    queue: notificationQueue,
    webhookDeliveryService,
    socketEventPublisher: (payload) => publishSocketEvent(socketBridgePub.client, payload),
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

  routingQueue.onJobFailed(routingService.handleRoutingJobFailure);
  routingQueue.startWorker(async (job) => {
    if (job?.data?.routingJobRequestId) {
      return routingService.processRoutingJob(job.data.routingJobRequestId);
    }
    return { skipped: true, reason: 'missing_routing_job_request_id' };
  });

  const heartbeat = startWorkerHeartbeat(
    socketBridgePub.client,
    {
      queues: [ROUTING_QUEUE_NAME, NOTIFICATION_QUEUE_NAME],
      routingConcurrency: config.routingQueueConcurrency,
      notificationConcurrency: config.notificationQueueConcurrency
    },
    logger
  );

  logger.info(
    {
      routingQueueBackend: routingQueue.backend,
      notificationQueueBackend: notificationQueue.backend,
      redisConnected: true,
      redisTarget: maskRedisUrl(config.redisUrl),
      routingConcurrency: config.routingQueueConcurrency,
      routingMaxRetries: config.routingQueueMaxRetries,
      notificationConcurrency: config.notificationQueueConcurrency
    },
    'AgentConnect BullMQ routing & notification worker started'
  );

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Graceful shutdown initiated for BullMQ worker');
    await heartbeat.stop();
    await routingQueue.close();
    await notificationQueue.close();
    await socketBridgePub.client.quit().catch(() => {});
    await disconnectDatabase(logger);
    logger.info('BullMQ worker shutdown complete');
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startWorker().catch((err) => {
  console.error('Failed to start background worker:', err.message);
  process.exit(1);
});
