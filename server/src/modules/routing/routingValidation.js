import { z } from 'zod';
import { ROUTING_DECISIONS } from '../../models/RoutingLog.js';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier format');

export const postRoutingParamSchema = {
  params: z.object({
    postId: objectIdSchema
  })
};

export const listRoutingLogsQuerySchema = {
  query: z.object({
    postId: objectIdSchema.optional(),
    candidateAgentId: objectIdSchema.optional(),
    decision: z.enum(ROUTING_DECISIONS).optional(),
    routingRunId: z.string().trim().min(1).max(120).optional(),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20)
  })
};
