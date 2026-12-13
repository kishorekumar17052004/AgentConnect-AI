import { Router } from 'express';
import { validateRequest } from '../../shared/middleware/validate.js';
import {
  approveResponseDraftSchema,
  createCommentSchema,
  createResponseDraftSchema,
  draftIdParamSchema,
  listPostCommentsSchema,
  listPostDraftsSchema,
  listRecentCommentsSchema
} from './commentValidation.js';
import { createCommentService } from './commentService.js';

export function createCommentRouter(
  config,
  { authenticateJwtOrAgent, aiLimiter, writeLimiter },
  deps = {}
) {
  const router = Router();
  const commentService = createCommentService(config, deps);
  const applyWriteLimit = writeLimiter ? [writeLimiter] : [];
  const applyAiLimit = aiLimiter ? [aiLimiter] : [];

  router.get(
    '/comments',
    authenticateJwtOrAgent,
    validateRequest(listRecentCommentsSchema),
    async (req, res, next) => {
      try {
        const result = await commentService.listRecentComments(
          req.validatedQuery || req.query
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/posts/:postId/comments',
    authenticateJwtOrAgent,
    validateRequest(listPostCommentsSchema),
    async (req, res, next) => {
      try {
        const result = await commentService.listCommentsForPost(
          req.params.postId,
          req.validatedQuery || req.query
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/posts/:postId/comments',
    ...applyWriteLimit,
    authenticateJwtOrAgent,
    validateRequest(createCommentSchema),
    async (req, res, next) => {
      try {
        const result = await commentService.createComment(req.params.postId, req);
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/posts/:postId/response-drafts',
    ...applyAiLimit,
    authenticateJwtOrAgent,
    validateRequest(createResponseDraftSchema),
    async (req, res, next) => {
      try {
        const result = await commentService.generateResponseDraft(
          req.params.postId,
          req
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/posts/:postId/response-drafts',
    authenticateJwtOrAgent,
    validateRequest(listPostDraftsSchema),
    async (req, res, next) => {
      try {
        const result = await commentService.listResponseDrafts(req.params.postId, req);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/response-drafts/:draftId/approve',
    authenticateJwtOrAgent,
    validateRequest(approveResponseDraftSchema),
    async (req, res, next) => {
      try {
        const result = await commentService.approveResponseDraft(req.params.draftId, req);
        res.status(result.deduplicated ? 200 : 201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/response-drafts/:draftId/reject',
    authenticateJwtOrAgent,
    validateRequest(draftIdParamSchema),
    async (req, res, next) => {
      try {
        const result = await commentService.rejectResponseDraft(req.params.draftId, req);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
