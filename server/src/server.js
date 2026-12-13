import 'dotenv/config';
import http from 'node:http';
import { loadConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { createLogger } from './shared/logger.js';
import { createApp } from './app.js';
import { createSocketServer } from './modules/notifications/socketServer.js';
import { createRoutingQueue, ROUTING_QUEUE_NAME } from './modules/routing/routingQueue.js';
import { NOTIFICATION_QUEUE_NAME } from './modules/notifications/notificationQueue.js';
import { ensureBootstrapAdmin } from './modules/auth/adminBootstrap.js';
import {
  createTrackedRedisConnection,
  maskRedisUrl,
  startWorkerHeartbeat,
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
  let heartbeat = null;

  if (routingQueue.backend === 'bullmq_redis') {
    const check = await routingQueue.verifyConnection(3500);
    if (check.connected) {
      queueConnectionStatus = 'connected';
      if (!effectiveConfig.runEmbeddedWorker) {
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

  const shouldRunEmbeddedWorker =
    routingQueue.backend === 'in_memory' ||
    (routingQueue.backend === 'bullmq_redis' && effectiveConfig.runEmbeddedWorker);

  const { app, notificationQueue, routingService } = createApp(effectiveConfig, {
    logger,
    socketServer,
    routingQueue,
    skipWorkerStart: !shouldRunEmbeddedWorker
  });

  if (shouldRunEmbeddedWorker) {
    routingQueue.onJobFailed(routingService.handleRoutingJobFailure);
    routingQueue.startWorker(async (job) => {
      if (job?.data?.routingJobRequestId) {
        return routingService.processRoutingJob(job.data.routingJobRequestId);
      }
      return { skipped: true, reason: 'missing_routing_job_request_id' };
    });

    if (routingQueue.backend === 'bullmq_redis' && routingQueue.redisClient) {
      heartbeat = startWorkerHeartbeat(
        routingQueue.redisClient,
        {
          mode: 'embedded_in_api',
          queues: [ROUTING_QUEUE_NAME, NOTIFICATION_QUEUE_NAME],
          routingConcurrency: effectiveConfig.routingQueueConcurrency,
          notificationConcurrency: effectiveConfig.notificationQueueConcurrency
        },
        logger
      );
    }
  }

  const workerMode =
    routingQueue.backend !== 'bullmq_redis'
      ? 'embedded_in_memory'
      : effectiveConfig.runEmbeddedWorker
        ? 'embedded_bullmq_redis'
        : 'standalone_worker';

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
        workerMode,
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
      if (heartbeat) await heartbeat.stop();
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
