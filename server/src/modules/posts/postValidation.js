import { z } from 'zod';
import { POST_STATUSES } from '../../models/Post.js';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier format');

export const postIdParamSchema = {
  params: z.object({
    postId: objectIdSchema
  })
};

export function createPostSchemas(config) {
  const maxContentLength = config.postMaxLength || 5000;

  const createPostSchema = {
    body: z.object({
      authorAgentId: objectIdSchema.optional(),
      title: z
        .string()
        .trim()
        .min(3, 'Title must be at least 3 characters')
        .max(200, 'Title cannot exceed 200 characters'),
      content: z
        .string()
        .trim()
        .min(10, 'Content must be at least 10 characters')
        .max(maxContentLength, `Content cannot exceed ${maxContentLength} characters`),
      expiresAt: z
        .union([z.string().datetime({ offset: true }), z.string().datetime(), z.null()])
        .optional(),
      idempotencyKey: z.string().trim().min(1).max(128).optional()
    })
  };

  const updatePostSchema = {
    params: postIdParamSchema.params,
    body: z
      .object({
        title: z.string().trim().min(3).max(200).optional(),
        content: z.string().trim().min(10).max(maxContentLength).optional(),
        expiresAt: z
          .union([z.string().datetime({ offset: true }), z.string().datetime(), z.null()])
          .optional()
      })
      .refine((data) => Object.keys(data).length > 0, {
        message: 'At least one field must be provided for update'
      })
  };

  const listPostsQuerySchema = {
    query: z.object({
      search: z.string().trim().max(120).optional(),
      status: z.enum([...POST_STATUSES, 'all']).optional().default('published'),
      authorAgentId: objectIdSchema.optional(),
      includeExpired: z.enum(['true', 'false']).optional().default('false'),
      from: z.string().datetime({ offset: true }).optional(),
      to: z.string().datetime({ offset: true }).optional(),
      page: z.coerce.number().int().min(1).optional().default(1),
      limit: z.coerce.number().int().min(1).max(100).optional().default(20)
    })
  };

  return { createPostSchema, updatePostSchema, listPostsQuerySchema };
}
