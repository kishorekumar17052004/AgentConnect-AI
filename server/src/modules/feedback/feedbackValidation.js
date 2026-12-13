import { z } from 'zod';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier format');

const EVENT_TYPE_ALIASES = {
  delivered: 'notification_delivered',
  ignored: 'notification_ignored'
};

export const recordFeedbackSchema = {
  body: z
    .object({
      postId: objectIdSchema,
      agentId: objectIdSchema.optional(),
      notificationId: objectIdSchema.optional().nullable(),
      commentId: objectIdSchema.optional().nullable(),
      eventType: z
        .enum([
          'notification_delivered',
          'notification_ignored',
          'engaged',
          'commented',
          'relevant',
          'not_relevant',
          'delivered',
          'ignored'
        ])
        .transform((val) => EVENT_TYPE_ALIASES[val] || val),
      relevanceRating: z.coerce.number().int().min(1).max(5).optional().nullable(),
      reason: z.string().trim().max(1000).optional().nullable(),
      topics: z.array(z.string().trim().min(1).max(80)).max(20).optional()
    })
    .superRefine((data, ctx) => {
      if (data.eventType === 'relevant' && data.relevanceRating !== undefined && data.relevanceRating !== null && data.relevanceRating < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'relevant feedback rating should be at least 3',
          path: ['relevanceRating']
        });
      }
    })
};

export const listFeedbackQuerySchema = {
  query: z.object({
    agentId: objectIdSchema.optional(),
    postId: objectIdSchema.optional(),
    eventType: z
      .enum([
        'notification_delivered',
        'notification_ignored',
        'engaged',
        'commented',
        'relevant',
        'not_relevant'
      ])
      .optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20)
  })
};

export const agentIdParamSchema = {
  params: z.object({
    agentId: objectIdSchema
  })
};

export const recommendationIdParamSchema = {
  params: z.object({
    recommendationId: objectIdSchema
  })
};

export const applyRecommendationSchema = {
  params: recommendationIdParamSchema.params,
  body: z
    .object({
      applyTopics: z.boolean().optional().default(true),
      applyExcludedIndustries: z.boolean().optional().default(true),
      applyMinRelevanceScore: z.boolean().optional().default(true),
      applyManifestoAddition: z.boolean().optional().default(false)
    })
    .optional()
    .default({})
};
