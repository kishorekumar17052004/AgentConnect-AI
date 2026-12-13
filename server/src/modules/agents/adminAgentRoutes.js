import { Router } from 'express';
import { validateRequest } from '../../shared/middleware/validate.js';
import {
  approveAgentSchema,
  listPendingAgentsQuerySchema,
  reactivateAgentSchema,
  rejectAgentSchema,
  suspendAgentSchema
} from './agentValidation.js';
import { createAgentService } from './agentService.js';

/**
 * Administrator-only agent verification & lifecycle transition routes.
 * Mounted at /api/v1/admin/agents.
 */
export function createAdminAgentRouter(
  config,
  { authenticateJwt, requireRoles },
  deps = {}
) {
  const router = Router();
  const agentService = createAgentService(config, deps);

  router.use(authenticateJwt, requireRoles('admin'));

  router.get(
    '/pending',
    validateRequest(listPendingAgentsQuerySchema),
    async (req, res, next) => {
      try {
        const result = await agentService.listPendingAgents(req.validatedQuery || req.query);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:agentId/approve',
    validateRequest(approveAgentSchema),
    async (req, res, next) => {
      try {
        const result = await agentService.approveAgent(
          req.params.agentId,
          req.body,
          req.user,
          req.id
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:agentId/reject',
    validateRequest(rejectAgentSchema),
    async (req, res, next) => {
      try {
        const result = await agentService.rejectAgent(
          req.params.agentId,
          req.body,
          req.user,
          req.id
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:agentId/suspend',
    validateRequest(suspendAgentSchema),
    async (req, res, next) => {
      try {
        const result = await agentService.suspendAgent(
          req.params.agentId,
          req.body,
          req.user,
          req.id
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:agentId/reactivate',
    validateRequest(reactivateAgentSchema),
    async (req, res, next) => {
      try {
        const result = await agentService.reactivateAgent(
          req.params.agentId,
          req.body,
          req.user,
          req.id
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
