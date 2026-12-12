import { Router } from 'express';
import { validateRequest } from '../../shared/middleware/validate.js';
import {
  listDeadLettersQuerySchema,
  listNotificationsQuerySchema,
  notificationIdParamSchema
} from './notificationValidation.js';

export function createNotificationRouter(
  _config,
  { authenticateJwt, authenticateJwtOrAgent },
  { notificationService }
) {
  const router = Router();

  router.get(
    '/notifications',
    authenticateJwt,
    validateRequest(listNotificationsQuerySchema),
    async (req, res, next) => {
      try {
        const result = await notificationService.listNotifications(
          req.validatedQuery || req.query,
          req
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/notifications/unread-count', authenticateJwt, async (req, res, next) => {
    try {
      const result = await notificationService.getUnreadCount(req);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/notifications/dead-letters',
    authenticateJwt,
    validateRequest(listDeadLettersQuerySchema),
    async (req, res, next) => {
      try {
        const result = await notificationService.listDeadLetters(
          req.validatedQuery || req.query,
          req
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/notifications/read-all', authenticateJwt, async (req, res, next) => {
    try {
      const result = await notificationService.markAllAsRead(req);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/notifications/:notificationId',
    authenticateJwt,
    validateRequest(notificationIdParamSchema),
    async (req, res, next) => {
      try {
        const result = await notificationService.getNotificationById(
          req.params.notificationId,
          req
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/notifications/:notificationId/read',
    authenticateJwtOrAgent,
    validateRequest(notificationIdParamSchema),
    async (req, res, next) => {
      try {
        const result = await notificationService.markAsRead(
          req.params.notificationId,
          req
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/notifications/:notificationId/engage',
    authenticateJwtOrAgent,
    validateRequest(notificationIdParamSchema),
    async (req, res, next) => {
      try {
        const result = await notificationService.markAsEngaged(
          req.params.notificationId,
          req
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/notifications/:notificationId/retry',
    authenticateJwt,
    validateRequest(notificationIdParamSchema),
    async (req, res, next) => {
      try {
        const result = await notificationService.retryNotification(
          req.params.notificationId,
          req
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
