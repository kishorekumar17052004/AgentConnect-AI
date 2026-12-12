import { z } from 'zod';
import { COMMENT_SOURCES } from '../../models/Comment.js';
import { DRAFT_TONES } from '../../models/ResponseDraft.js';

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
    notificationId: objectIdSchema.optional(),
    tone: z.enum(DRAFT_TONES).optional().default('professional'),
    requireApproval: z.boolean().optional()
  })
};

export const draftIdParamSchema = {
  params: z.object({
    draftId: objectIdSchema
  })
};

export const approveResponseDraftSchema = {
  params: draftIdParamSchema.params,
  body: z.object({
    content: z
      .string()
      .trim()
      .min(1, 'Comment cannot be empty')
      .max(2000, 'Comment cannot exceed 2000 characters')
      .optional()
  })
};

export const listPostDraftsSchema = {
  params: z.object({
    postId: objectIdSchema
  })
};

export const listRecentCommentsSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20)
  })
};
