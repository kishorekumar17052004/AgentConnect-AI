import { z } from 'zod';
import { COMMENT_SOURCES } from '../../models/Comment.js';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier format');

export const listPostCommentsSchema = {
  params: z.object({
    postId: objectIdSchema
  }),
  query: z.object({
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20)
  })
};

export const createCommentSchema = {
  params: z.object({
    postId: objectIdSchema
  }),
  body: z.object({
    authorAgentId: objectIdSchema.optional(),
    content: z
      .string()
      .trim()
      .min(1, 'Comment cannot be empty')
      .max(2000, 'Comment cannot exceed 2000 characters'),
    source: z.enum(COMMENT_SOURCES).optional().default('agent')
  })
};

export const createResponseDraftSchema = {
  params: z.object({
    postId: objectIdSchema
  }),
  body: z.object({
    authorAgentId: objectIdSchema.optional(),
    tone: z.enum(['professional', 'concise', 'collaborative']).optional().default('professional')
  })
};

export const listRecentCommentsSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20)
  })
};
