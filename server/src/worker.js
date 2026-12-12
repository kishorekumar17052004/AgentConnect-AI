import 'dotenv/config';
import { loadConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { createLogger } from './shared/logger.js';
import { createNotificationQueue } from './modules/notifications/notificationQueue.js';
import { createWebhookDeliveryService } from './modules/notifications/webhookDeliveryService.js';
import { createNotificationService } from './modules/notifications/notificationService.js';

async function startWorker() {
  const config = loadConfig(process.env);
  const logger = createLogger({ level: config.logLevel, nodeEnv: config.nodeEnv });

  if (!config.useRedisQueue || !config.redisUrl) {
    throw new Error('REDIS_URL and USE_REDIS_QUEUE=true are required to run standalone BullMQ worker');
  }

  await connectDatabase(config.mongodbUri, logger);

  const queue = createNotificationQueue(config, { logger });
  const webhookDeliveryService = createWebhookDeliveryService(config);
  createNotificationService(config, {
    queue,
    webhookDeliveryService,
    logger
  });

  logger.info({ queueBackend: queue.backend }, 'AgentConnect BullMQ notification worker started');

  const shutdown = async (signal) => {
    logger.info({ signal }, 'Shutting down BullMQ notification worker');
    await queue.close();
    await disconnectDatabase(logger);
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startWorker().catch((err) => {
  console.error('Failed to start notification worker:', err.message);
  process.exit(1);
});
