import { Router } from 'express';
import { getDatabaseStatus } from '../config/database.js';

/**
 * Health check router reporting API liveness and Mongoose connectivity.
 * @param {{ nodeEnv: string }} config
 */
export function createHealthRouter(config) {
  const router = Router();

  router.get('/health', (_req, res) => {
    const database = getDatabaseStatus();
    const isHealthy = database.status === 'connected';

    res.status(isHealthy ? 200 : 503).json({
      status: isHealthy ? 'ok' : 'degraded',
      service: 'agentconnect-api',
      environment: config.nodeEnv,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      database
    });
  });

  return router;
}
