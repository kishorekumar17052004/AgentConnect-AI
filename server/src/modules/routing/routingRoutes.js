import { Router } from 'express';
import { validateRequest } from '../../shared/middleware/validate.js';
import {
  listRoutingLogsQuerySchema,
  postRoutingParamSchema
} from './routingValidation.js';
import { createRoutingService } from './routingService.js';

export function createRoutingRouter(
  config,
  { authenticateJwt, authenticateJwtOrAgent, aiLimiter },
  deps = {}
) {
  const router = Router();
  const routingService = deps.routingService || createRoutingService(config, deps);
  const applyAiLimit = aiLimiter ? [aiLimiter] : [];

  router.post(
    '/posts/:postId/route',
    ...applyAiLimit,
    authenticateJwtOrAgent,
    validateRequest(postRoutingParamSchema),
    async (req, res, next) => {
      try {
        const result = await routingService.triggerPostRouting(req.params.postId, req);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/posts/:postId/routing',
    authenticateJwtOrAgent,
    validateRequest(postRoutingParamSchema),
    async (req, res, next) => {
      try {
        const result = await routingService.getPostRoutingSummary(req.params.postId, req);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/routing-logs',
    authenticateJwt,
    validateRequest(listRoutingLogsQuerySchema),
    async (req, res, next) => {
      try {
        const result = await routingService.listRoutingLogs(
          req.validatedQuery || req.query,
          req
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
