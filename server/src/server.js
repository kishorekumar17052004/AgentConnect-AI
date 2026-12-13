import 'dotenv/config';
import http from 'node:http';
import { loadConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { createLogger } from './shared/logger.js';
import { createApp } from './app.js';
import { createSocketServer } from './modules/notifications/socketServer.js';
import { createRoutingQueue } from './modules/routing/routingQueue.js';
import { ensureBootstrapAdmin } from './modules/auth/adminBootstrap.js';

async function startServer() {
  const config = loadConfig(process.env);
  const logger = createLogger({ level: config.logLevel, nodeEnv: config.nodeEnv });

  await connectDatabase(config.mongodbUri, logger);
  await ensureBootstrapAdmin(config, logger);

  const httpServer = http.createServer();
  const socketServer = createSocketServer(httpServer, config, { logger });
  const routingQueue = createRoutingQueue(config, { logger });
  const { app, notificationQueue, routingService } = createApp(config, {
    logger,
    socketServer,
    routingQueue
  });

  // In single-process mode without Redis, run the in-memory routing worker alongside the API
  if (!config.useRedisQueue || !config.redisUrl) {
    routingQueue.startWorker(async (job) => {
      if (job?.data?.routingJobRequestId) {
        await routingService.processRoutingJob(job.data.routingJobRequestId);
      }
    });
  }

  httpServer.on('request', app);

  httpServer.listen(config.port, () => {
    logger.info(
      { port: config.port, routingQueueBackend: routingQueue.backend },
      'AgentConnect API & Socket.IO server listening'
    );
  });

  const shutdown = async (signal) => {
    logger.info({ signal }, 'Graceful shutdown initiated');
    httpServer.close(async () => {
      await socketServer.close();
      await routingQueue.close();
      if (notificationQueue) {
        await notificationQueue.close();
      }
      await disconnectDatabase(logger);
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('Failed to start AgentConnect API server:', err.message);
  process.exit(1);
});
