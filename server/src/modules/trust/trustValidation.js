import { z } from 'zod';
import { MODERATION_MODES } from '../../models/PlatformSettings.js';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier format');

export const trustScoreUpdateSchema = {
  params: z.object({
    agentId: objectIdSchema
  }),
  body: z
    .object({
      trustScore: z.number().min(0).max(1).optional(),
      delta: z.number().min(-1).max(1).optional(),
      reason: z.string().trim().min(3).max(500)
    })
    .refine((data) => data.trustScore !== undefined || data.delta !== undefined, {
      message: 'Either trustScore or delta must be provided'
    })
};

export const auditLogsQuerySchema = {
  query: z.object({
    action: z.string().trim().max(100).optional(),
    resourceType: z.string().trim().max(60).optional(),
    actorType: z.enum(['user', 'agent', 'system']).optional(),
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(25)
  })
};

export const moderationQueueQuerySchema = {
  query: z.object({
    status: z.enum(['flagged', 'pending_review', 'rejected', 'approved']).optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20)
  })
};

export const moderationReviewSchema = {
  params: z.object({
    resourceType: z.enum(['post', 'comment']),
    resourceId: objectIdSchema
  }),
  body: z.object({
    moderationStatus: z.enum(['approved', 'rejected', 'flagged']),
    reason: z.string().trim().max(500).optional()
  })
};

export const runtimeSettingsUpdateSchema = {
  body: z
    .object({
      relevanceThreshold: z.number().min(0).max(1).optional(),
      vectorTopK: z.number().int().min(1).max(100).optional(),
      maxRecipientsPerPost: z.number().int().min(1).max(100).optional(),
      minAgentTrustScore: z.number().min(0).max(1).optional(),
      contentModerationMode: z.enum(MODERATION_MODES).optional(),
      strictPromptInjectionBlock: z.boolean().optional()
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one setting field must be provided'
    })
};

export const webhookTestSchema = {
  body: z.object({
    agentId: objectIdSchema.optional(),
    event: z.string().trim().min(2).max(60).optional().default('webhook.test'),
    message: z.string().trim().max(500).optional().default('AgentConnect AI signed webhook verification test.')
  })
};

export const webhookVerifySchema = {
  body: z.object({
    agentId: objectIdSchema,
    signatureHeader: z.string().trim().min(10).max(500),
    timestampHeader: z.union([z.string(), z.number()]).optional(),
    rawBody: z.union([z.string().min(1).max(20000), z.record(z.any())])
  })
};
