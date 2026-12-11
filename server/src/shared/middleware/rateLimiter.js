import rateLimit from 'express-rate-limit';

/**
 * Create rate limiters for general API endpoints and stricter auth/registration routes.
 */
export function createRateLimiters(config) {
  const buildHandler = (message) => (req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message,
        requestId: req.id
      }
    });
  };

  const apiLimiter = rateLimit({
    windowMs: config.rateLimitWindowMs,
    max: config.rateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    handler: buildHandler('Too many requests, please retry later.')
  });

  const authLimiter = rateLimit({
    windowMs: config.rateLimitWindowMs,
    max: config.authRateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    handler: buildHandler('Too many authentication attempts, please retry later.')
  });

  return { apiLimiter, authLimiter };
}
