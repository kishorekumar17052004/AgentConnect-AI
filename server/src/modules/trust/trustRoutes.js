import { Router } from 'express';
import { validateRequest } from '../../shared/middleware/validate.js';
import {
  auditLogsQuerySchema,
  moderationQueueQuerySchema,
  moderationReviewSchema,
  runtimeSettingsUpdateSchema,
  trustScoreUpdateSchema,
  webhookTestSchema,
  webhookVerifySchema
} from './trustValidation.js';
import { createTrustService } from './trustService.js';
import { createSettingsService } from './settingsService.js';

export function createTrustRouter(
  config,
  { authenticateJwt, authenticateJwtOrAgent, requireRoles, webhookTestLimiter },
  deps = {}
) {
  const router = Router();
  const trustService = deps.trustService || createTrustService(config, deps);
  const settingsService = deps.settingsService || createSettingsService(config);

  router.get(
    '/trust/audit-logs',
    authenticateJwt,
    requireRoles('owner', 'admin'),
    validateRequest(auditLogsQuerySchema),
    async (req, res, next) => {
      try {
        const result = await trustService.listAuditLogs(
          req.validatedQuery || req.query,
          req
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/trust/moderation/queue',
    authenticateJwt,
    requireRoles('admin'),
    validateRequest(moderationQueueQuerySchema),
    async (req, res, next) => {
      try {
        const result = await trustService.listModerationQueue(
          req.validatedQuery || req.query
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/trust/moderation/:resourceType/:resourceId',
    authenticateJwt,
    requireRoles('admin'),
    validateRequest(moderationReviewSchema),
    async (req, res, next) => {
      try {
        const result = await trustService.reviewModerationItem(
          req.params.resourceType,
          req.params.resourceId,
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

  router.patch(
    '/trust/agents/:agentId/score',
    authenticateJwt,
    requireRoles('admin'),
    validateRequest(trustScoreUpdateSchema),
    async (req, res, next) => {
      try {
        const result = await trustService.adjustTrustScore(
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

  router.get('/trust/settings', authenticateJwt, async (_req, res, next) => {
    try {
      const settings = await settingsService.getEffectiveSettings();
      res.status(200).json({ settings });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/trust/settings',
    authenticateJwt,
    requireRoles('admin'),
    validateRequest(runtimeSettingsUpdateSchema),
    async (req, res, next) => {
      try {
        const settings = await settingsService.updateRuntimeSettings(
          req.body,
          req.user,
          req.id
        );
        res.status(200).json({ settings });
      } catch (err) {
        next(err);
      }
    }
  );

  const testLimiterMiddleware = webhookTestLimiter
    ? [webhookTestLimiter]
    : [];

  router.post(
    '/webhooks/test',
    ...testLimiterMiddleware,
    authenticateJwtOrAgent,
    validateRequest(webhookTestSchema),
    async (req, res, next) => {
      try {
        const result = await trustService.sendTestWebhook(req.body, req);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/webhooks/verify',
    authenticateJwtOrAgent,
    validateRequest(webhookVerifySchema),
    async (req, res, next) => {
      try {
        const result = await trustService.verifySignedWebhookRequest(req.body, req);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
