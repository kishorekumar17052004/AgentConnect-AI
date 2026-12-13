import { Router } from 'express';
import { validateRequest } from '../../shared/middleware/validate.js';
import {
  agentIdParamSchema,
  applyRecommendationSchema,
  listFeedbackQuerySchema,
  recommendationIdParamSchema,
  recordFeedbackSchema
} from './feedbackValidation.js';
import { createFeedbackService } from './feedbackService.js';

export function createFeedbackRouter(
  config,
  { authenticateJwt, authenticateJwtOrAgent, writeLimiter },
  deps = {}
) {
  const router = Router();
  const feedbackService = deps.feedbackService || createFeedbackService(config, deps);
  const applyWriteLimit = writeLimiter ? [writeLimiter] : [];

  router.post(
    '/feedback',
    ...applyWriteLimit,
    authenticateJwtOrAgent,
    validateRequest(recordFeedbackSchema),
    async (req, res, next) => {
      try {
        const result = await feedbackService.recordFeedback(req.body, req);
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/feedback',
    authenticateJwtOrAgent,
    validateRequest(listFeedbackQuerySchema),
    async (req, res, next) => {
      try {
        const result = await feedbackService.listFeedback(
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
    '/feedback/insights/:agentId',
    authenticateJwtOrAgent,
    validateRequest(agentIdParamSchema),
    async (req, res, next) => {
      try {
        const result = await feedbackService.getAgentRelevanceInsights(
          req.params.agentId,
          req
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/feedback/recommendations/:agentId',
    authenticateJwtOrAgent,
    validateRequest(agentIdParamSchema),
    async (req, res, next) => {
      try {
        const result = await feedbackService.listRecommendations(
          req.params.agentId,
          req
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/feedback/recommendations/:agentId/propose',
    ...applyWriteLimit,
    authenticateJwtOrAgent,
    validateRequest(agentIdParamSchema),
    async (req, res, next) => {
      try {
        const result = await feedbackService.createPreferenceProposal(
          req.params.agentId,
          req
        );
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/feedback/recommendations/:recommendationId/apply',
    ...applyWriteLimit,
    authenticateJwt,
    validateRequest(applyRecommendationSchema),
    async (req, res, next) => {
      try {
        const result = await feedbackService.applyPreferenceRecommendation(
          req.params.recommendationId,
          req.body,
          req
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/feedback/recommendations/:recommendationId/dismiss',
    ...applyWriteLimit,
    authenticateJwt,
    validateRequest(recommendationIdParamSchema),
    async (req, res, next) => {
      try {
        const result = await feedbackService.dismissPreferenceRecommendation(
          req.params.recommendationId,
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
