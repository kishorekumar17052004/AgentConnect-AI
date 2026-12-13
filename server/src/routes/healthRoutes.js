import { Router } from 'express';
import { getDatabaseStatus } from '../config/database.js';
import { readWorkerHeartbeat } from '../modules/notifications/redisManager.js';

/**
 * Health check router reporting API liveness, Mongoose connectivity,
 * BullMQ/Redis queue status, and background worker heartbeat.
 */
export function createHealthRouter(config, { routingQueue = null, notificationQueue = null } = {}) {
  const router = Router();

  router.get('/health', async (_req, res) => {
    const database = getDatabaseStatus();
    const isDbHealthy = database.status === 'connected';

    const [routingHealth, notificationHealth] = await Promise.all([
      routingQueue?.getHealth ? routingQueue.getHealth({ liveCheck: true }) : null,
      notificationQueue?.getHealth ? notificationQueue.getHealth({ liveCheck: false }) : null
    ]);

    const usesRedis = routingHealth?.backend === 'bullmq_redis' || notificationHealth?.backend === 'bullmq_redis';
    const isQueueHealthy = usesRedis ? Boolean(routingHealth?.redisConnected) : true;

    let worker = {
      status: usesRedis ? 'unknown' : 'embedded_in_memory',
      active: !usesRedis
    };

    if (usesRedis) {
      if (routingHealth?.redisConnected && routingQueue?.redisClient) {
        worker = await readWorkerHeartbeat(routingQueue.redisClient);
      } else {
        worker = {
          status: 'degraded',
          active: false,
          error: routingHealth?.lastError || 'Redis unavailable'
        };
      }
    }

    const isHealthy = isDbHealthy && isQueueHealthy;

    res.status(isHealthy ? 200 : 503).json({
      status: isHealthy ? 'ok' : 'degraded',
      service: 'agentconnect-api',
      environment: config.nodeEnv,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      database,
      queues: {
        routing: routingHealth || {
          backend: config.useRedisQueue && config.redisUrl ? 'bullmq_redis' : 'in_memory',
          status: 'uninitialized',
          redisConnected: false
        },
        notification: notificationHealth || {
          backend: config.useRedisQueue && config.redisUrl ? 'bullmq_redis' : 'in_memory',
          status: 'uninitialized',
          redisConnected: false
        }
      },
      worker
    });
  });

  return router;
}
