import { Router } from 'express';
import { validateRequest } from '../../shared/middleware/validate.js';
import {
  changePasswordSchema,
  loginUserSchema,
  registerUserSchema
} from './authValidation.js';
import { createAuthService } from './authService.js';

export function createAuthRouter(config, { authenticateJwt, authLimiter }) {
  const router = Router();
  const authService = createAuthService(config);

  router.post(
    '/register',
    authLimiter,
    validateRequest(registerUserSchema),
    async (req, res, next) => {
      try {
        const result = await authService.registerUser(req.body, req.id);
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/login',
    authLimiter,
    validateRequest(loginUserSchema),
    async (req, res, next) => {
      try {
        const result = await authService.loginUser(req.body, req.id);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/logout', authenticateJwt, async (req, res, next) => {
    try {
      await authService.logoutUser(req.user.id, req.id);
      res.status(200).json({ message: 'Logged out successfully' });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/change-password',
    authenticateJwt,
    validateRequest(changePasswordSchema),
    async (req, res, next) => {
      try {
        const result = await authService.changePassword(req.user.id, req.body, req.id);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/revoke-sessions', authenticateJwt, async (req, res, next) => {
    try {
      const result = await authService.revokeAllSessions(req.user.id, req.id);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', authenticateJwt, async (req, res, next) => {
    try {
      const user = await authService.getCurrentUser(req.user.id);
      res.status(200).json({ user });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
