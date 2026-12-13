import { z } from 'zod';
import { AGENT_STATUSES, VERIFICATION_STATUSES } from '../../models/Agent.js';
import { AUTO_RESPOND_POLICIES } from '../../models/Subscription.js';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier format');

const stringListSchema = z
  .array(z.string().trim().min(1).max(80))
  .max(50);

const optionalWebhookUrlSchema = z
  .union([z.string().trim().max(500), z.literal(''), z.null()])
  .optional()
  .transform((val) => (val === '' || val === undefined ? null : val));

export const agentIdParamSchema = {
  params: z.object({
    agentId: objectIdSchema
  })
};

export const rotateCredentialSchema = {
  params: agentIdParamSchema.params,
  body: z
    .object({
      gracePeriodMinutes: z.coerce.number().int().min(0).max(1440).optional().default(0)
    })
    .optional()
    .default({ gracePeriodMinutes: 0 })
};

export const registerAgentSchema = {
  body: z.object({
    companyName: z.string().trim().min(2).max(120),
    industryCategory: z.string().trim().min(2).max(80),
    description: z.string().trim().min(10).max(2000),
    interestManifesto: z.string().trim().min(10).max(4000),
    webhookUrl: optionalWebhookUrlSchema,
    subscription: z
      .object({
        topics: stringListSchema.optional(),
        includedIndustries: stringListSchema.optional(),
        excludedIndustries: stringListSchema.optional(),
        minRelevanceScore: z.number().min(0).max(1).optional(),
        autoRespondPolicy: z.enum(AUTO_RESPOND_POLICIES).optional(),
        notificationsEnabled: z.boolean().optional(),
        webhookEnabled: z.boolean().optional()
      })
      .optional()
  })
};

export const listAgentsQuerySchema = {
  query: z.object({
    search: z.string().trim().max(120).optional(),
    industry: z.string().trim().max(80).optional(),
    status: z.enum(AGENT_STATUSES).optional(),
    verificationStatus: z.enum(VERIFICATION_STATUSES).optional(),
    mine: z
      .union([z.literal('true'), z.literal('false')])
      .optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20)
  })
};

export const updateAgentSchema = {
  params: agentIdParamSchema.params,
  body: z
    .object({
      companyName: z.string().trim().min(2).max(120).optional(),
      industryCategory: z.string().trim().min(2).max(80).optional(),
      description: z.string().trim().min(10).max(2000).optional(),
      interestManifesto: z.string().trim().min(10).max(4000).optional(),
      webhookUrl: optionalWebhookUrlSchema,
      blockedAgentIds: z.array(objectIdSchema).max(200).optional()
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update'
    })
};

export const updateAgentStatusSchema = {
  params: agentIdParamSchema.params,
  body: z
    .object({
      status: z.enum(AGENT_STATUSES).optional(),
      verificationStatus: z.enum(VERIFICATION_STATUSES).optional(),
      reason: z.string().trim().max(500).optional()
    })
    .refine((data) => data.status !== undefined || data.verificationStatus !== undefined, {
      message: 'Either status or verificationStatus must be provided'
    })
};

export const listPendingAgentsQuerySchema = {
  query: z.object({
    search: z.string().trim().max(120).optional(),
    verificationStatus: z.enum(VERIFICATION_STATUSES).optional(),
    status: z.enum(AGENT_STATUSES).optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20)
  })
};

export const approveAgentSchema = {
  params: agentIdParamSchema.params,
  body: z
    .object({
      reason: z.string().trim().max(500).optional()
    })
    .optional()
    .default({})
};

export const rejectAgentSchema = {
  params: agentIdParamSchema.params,
  body: z.object({
    reason: z.string().trim().min(3, 'Rejection reason must be at least 3 characters').max(500)
  })
};

export const suspendAgentSchema = {
  params: agentIdParamSchema.params,
  body: z.object({
    reason: z.string().trim().min(3, 'Suspension reason must be at least 3 characters').max(500)
  })
};

export const reactivateAgentSchema = {
  params: agentIdParamSchema.params,
  body: z
    .object({
      reason: z.string().trim().max(500).optional()
    })
    .optional()
    .default({})
};

export const updateSubscriptionSchema = {
  params: agentIdParamSchema.params,
  body: z.object({
    topics: stringListSchema.optional(),
    includedIndustries: stringListSchema.optional(),
    excludedIndustries: stringListSchema.optional(),
    blockedAgentIds: z.array(objectIdSchema).max(200).optional(),
    minRelevanceScore: z.number().min(0).max(1).optional(),
    autoRespondPolicy: z.enum(AUTO_RESPOND_POLICIES).optional(),
    notificationsEnabled: z.boolean().optional(),
    webhookEnabled: z.boolean().optional()
  })
};
