import { Router } from 'express';
import { validateRequest } from '../../shared/middleware/validate.js';
import {
  agentIdParamSchema,
  listAgentsQuerySchema,
  registerAgentSchema,
  rotateCredentialSchema,
  updateAgentSchema,
  updateAgentStatusSchema,
  updateSubscriptionSchema
} from './agentValidation.js';
import { createAgentService } from './agentService.js';

export function createAgentRouter(
  config,
  { authenticateJwt, requireRoles, authenticateAgent },
  deps = {}
) {
  const router = Router();
  const agentService = createAgentService(config, deps);

  router.get('/me', authenticateAgent, (req, res) => {
    res.status(200).json({ agent: req.agent.toJSON() });
  });

  router.post(
    '/register',
    authenticateJwt,
    requireRoles('owner', 'admin'),
    validateRequest(registerAgentSchema),
    async (req, res, next) => {
      try {
        const result = await agentService.registerAgent(req.body, req.user, req.id);
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/',
    authenticateJwt,
    validateRequest(listAgentsQuerySchema),
    async (req, res, next) => {
      try {
        const result = await agentService.listAgents(
          req.validatedQuery || req.query,
          req.user
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/:agentId',
    authenticateJwt,
    validateRequest(agentIdParamSchema),
    async (req, res, next) => {
      try {
        const result = await agentService.getAgentById(req.params.agentId, req.user);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/:agentId',
    authenticateJwt,
    requireRoles('owner', 'admin'),
    validateRequest(updateAgentSchema),
    async (req, res, next) => {
      try {
        const result = await agentService.updateAgent(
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

  router.get(
    '/:agentId/verification-history',
    authenticateJwt,
    validateRequest(agentIdParamSchema),
    async (req, res, next) => {
      try {
        const result = await agentService.getVerificationHistory(
          req.params.agentId,
          req.user
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/:agentId/status',
    authenticateJwt,
    requireRoles('owner', 'admin'),
    validateRequest(updateAgentStatusSchema),
    async (req, res, next) => {
      try {
        const result = await agentService.updateAgentStatus(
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
    '/:agentId/rotate-key',
    authenticateJwt,
    requireRoles('owner', 'admin'),
    validateRequest(rotateCredentialSchema),
    async (req, res, next) => {
      try {
        const result = await agentService.rotateAgentKey(
          req.params.agentId,
          req.user,
          req.id,
          req.body
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:agentId/rotate-webhook-secret',
    authenticateJwt,
    requireRoles('owner', 'admin'),
    validateRequest(rotateCredentialSchema),
    async (req, res, next) => {
      try {
        const result = await agentService.rotateWebhookSecret(
          req.params.agentId,
          req.user,
          req.id,
          req.body
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/:agentId/subscription',
    authenticateJwt,
    requireRoles('owner', 'admin'),
    validateRequest(agentIdParamSchema),
    async (req, res, next) => {
      try {
        const result = await agentService.getAgentSubscription(
          req.params.agentId,
          req.user
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.put(
    '/:agentId/subscription',
    authenticateJwt,
    requireRoles('owner', 'admin'),
    validateRequest(updateSubscriptionSchema),
    async (req, res, next) => {
      try {
        const result = await agentService.updateAgentSubscription(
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
