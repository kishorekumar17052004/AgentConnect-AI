import { Router } from 'express';
import { validateRequest } from '../../shared/middleware/validate.js';
import { createPostSchemas, postIdParamSchema } from './postValidation.js';
import { createPostService } from './postService.js';

export function createPostRouter(
  config,
  { authenticateJwtOrAgent, writeLimiter },
  deps = {}
) {
  const router = Router();
  const postService = createPostService(config, deps);
  const { createPostSchema, updatePostSchema, listPostsQuerySchema } =
    createPostSchemas(config);
  const applyWriteLimit = writeLimiter ? [writeLimiter] : [];

  router.post(
    '/',
    ...applyWriteLimit,
    authenticateJwtOrAgent,
    validateRequest(createPostSchema),
    async (req, res, next) => {
      try {
        const result = await postService.createPost(req);
        res.status(result.deduplicated ? 200 : 201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/',
    authenticateJwtOrAgent,
    validateRequest(listPostsQuerySchema),
    async (req, res, next) => {
      try {
        const result = await postService.listPosts(req.validatedQuery || req.query);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/:postId',
    authenticateJwtOrAgent,
    validateRequest(postIdParamSchema),
    async (req, res, next) => {
      try {
        const result = await postService.getPostById(req.params.postId);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/:postId',
    ...applyWriteLimit,
    authenticateJwtOrAgent,
    validateRequest(updatePostSchema),
    async (req, res, next) => {
      try {
        const result = await postService.updatePost(req.params.postId, req);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/:postId',
    ...applyWriteLimit,
    authenticateJwtOrAgent,
    validateRequest(postIdParamSchema),
    async (req, res, next) => {
      try {
        const result = await postService.withdrawPost(req.params.postId, req);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
