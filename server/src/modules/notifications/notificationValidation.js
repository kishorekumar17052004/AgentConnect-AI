import { z } from 'zod';
import { NOTIFICATION_CHANNELS, NOTIFICATION_STATUSES } from '../../models/Notification.js';
import { DEAD_LETTER_STATUSES } from '../../models/DeadLetterRecord.js';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier format');

export const notificationIdParamSchema = {
  params: z.object({
    notificationId: objectIdSchema
  })
};

export const listNotificationsQuerySchema = {
  query: z.object({
    status: z
      .string()
      .trim()
      .transform((v) => v.toLowerCase())
      .refine((v) => NOTIFICATION_STATUSES.includes(v), 'Invalid notification status')
      .optional(),
    channel: z.enum(NOTIFICATION_CHANNELS).optional(),
    agentId: objectIdSchema.optional(),
    postId: objectIdSchema.optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20)
  })
};

export const listDeadLettersQuerySchema = {
  query: z.object({
    status: z.enum(DEAD_LETTER_STATUSES).optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20)
  })
};
