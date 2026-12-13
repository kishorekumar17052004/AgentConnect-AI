import 'dotenv/config';
import http from 'node:http';
import { loadConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { createLogger } from './shared/logger.js';
import { createApp } from './app.js';
import { createSocketServer } from './modules/notifications/socketServer.js';
import { createRoutingQueue } from './modules/routing/routingQueue.js';
import { ensureBootstrapAdmin } from './modules/auth/adminBootstrap.js';
import {
  createTrackedRedisConnection,
  maskRedisUrl,
  subscribeSocketEvents
} from './modules/notifications/redisManager.js';

async function startServer() {
  const config = loadConfig(process.env);
  const logger = createLogger({ level: config.logLevel, nodeEnv: config.nodeEnv });

  await connectDatabase(config.mongodbUri, logger);
  await ensureBootstrapAdmin(config, logger);

  const httpServer = http.createServer();
  const socketServer = createSocketServer(httpServer, config, { logger });

  let effectiveConfig = config;
  let routingQueue = createRoutingQueue(effectiveConfig, { logger });
  let queueConnectionStatus = 'in_memory_fallback';
  let redisBridgeSub = null;
  let unsubscribeSocketBridge = null;

  if (routingQueue.backend === 'bullmq_redis') {
    const check = await routingQueue.verifyConnection(3500);
    if (check.connected) {
      queueConnectionStatus = 'connected';
      try {
        redisBridgeSub = createTrackedRedisConnection(effectiveConfig.redisUrl, {
          logger,
          name: 'socket-event-subscriber',
          maxRetriesPerRequest: null,
          enableReadyCheck: false
        });
        unsubscribeSocketBridge = await subscribeSocketEvents(
          redisBridgeSub.client,
          socketServer,
          logger
        );
      } catch (err) {
        logger.warn({ error: err?.message }, 'Failed to subscribe to Redis socket bridge');
      }
    } else {
      logger.error(
        {
          redisTarget: maskRedisUrl(effectiveConfig.redisUrl),
          error: check.error,
          nodeEnv: effectiveConfig.nodeEnv
        },
        'Configured Redis connection failed during API startup'
      );

      if (effectiveConfig.nodeEnv === 'production') {
        await routingQueue.close();
        await socketServer.close();
        await disconnectDatabase(logger);
        throw new Error(
          `Redis connection failed in production (${check.error || 'unreachable'}); refusing to start without BullMQ`
        );
      }

      if (effectiveConfig.queueDevFallback) {
        logger.warn(
          { redisTarget: maskRedisUrl(effectiveConfig.redisUrl) },
          'QUEUE_DEV_FALLBACK=true enabled in non-production: explicitly falling back to in-memory queue'
        );
        await routingQueue.close();
        effectiveConfig = Object.freeze({ ...effectiveConfig, useRedisQueue: false });
        routingQueue = createRoutingQueue(effectiveConfig, { logger });
        queueConnectionStatus = 'in_memory_fallback';
      } else {
        queueConnectionStatus = 'degraded';
      }
    }
  } else {
    logger.warn(
      {
        routingQueueBackend: routingQueue.backend,
        redisConfigured: Boolean(effectiveConfig.redisUrl),
        nodeEnv: effectiveConfig.nodeEnv
      },
      'Running with in-memory queue fallback (development/test only; set USE_REDIS_QUEUE=true and start Redis for BullMQ)'
    );
  }

  const { app, notificationQueue, routingService } = createApp(effectiveConfig, {
    logger,
    socketServer,
    routingQueue
  });

  if (routingQueue.backend === 'in_memory') {
    routingQueue.startWorker(async (job) => {
      if (job?.data?.routingJobRequestId) {
        await routingService.processRoutingJob(job.data.routingJobRequestId);
      }
    });
  }

  httpServer.on('request', app);

  httpServer.listen(effectiveConfig.port, () => {
    logger.info(
      {
        port: effectiveConfig.port,
        nodeEnv: effectiveConfig.nodeEnv,
        routingQueueBackend: routingQueue.backend,
        notificationQueueBackend: notificationQueue.backend,
        queueStatus: queueConnectionStatus,
        redisConnected: queueConnectionStatus === 'connected',
        workerMode: routingQueue.backend === 'bullmq_redis' ? 'standalone_worker' : 'embedded_in_memory',
        routingConcurrency: effectiveConfig.routingQueueConcurrency,
        routingMaxRetries: effectiveConfig.routingQueueMaxRetries
      },
      'AgentConnect API & Socket.IO server listening'
    );
  });

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Graceful shutdown initiated');
    httpServer.close(async () => {
      if (unsubscribeSocketBridge) await unsubscribeSocketBridge();
      if (redisBridgeSub?.client) await redisBridgeSub.client.quit().catch(() => {});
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
