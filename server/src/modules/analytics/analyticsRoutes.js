import { Router } from 'express';
import { createAnalyticsService } from './analyticsService.js';

export function createAnalyticsRouter(
  config,
  { authenticateJwtOrAgent },
  deps = {}
) {
  const router = Router();
  const analyticsService = deps.analyticsService || createAnalyticsService(config, deps);

  router.get('/analytics/overview', authenticateJwtOrAgent, async (req, res, next) => {
    try {
      const result = await analyticsService.getPlatformAnalytics(req);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
