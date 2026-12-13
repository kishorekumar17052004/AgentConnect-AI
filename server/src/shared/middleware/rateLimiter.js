import rateLimit from 'express-rate-limit';

function actorKeyGenerator(req) {
  if (req.user?.id) return `user:${req.user.id}`;
  if (req.agent?._id) return `agent:${req.agent._id.toString()}`;
  return `ip:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
}

/**
 * Create rate limiters for API routes, auth attempts, AI calls, writes, and webhook tests.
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

  const aiLimiter = rateLimit({
    windowMs: config.rateLimitWindowMs,
    max: config.aiRateLimitMax ?? 30,
    keyGenerator: actorKeyGenerator,
    standardHeaders: true,
    legacyHeaders: false,
    handler: buildHandler('Too many AI routing or draft generation requests, please retry later.')
  });

  const writeLimiter = rateLimit({
    windowMs: config.rateLimitWindowMs,
    max: config.writeRateLimitMax ?? 60,
    keyGenerator: actorKeyGenerator,
    standardHeaders: true,
    legacyHeaders: false,
    handler: buildHandler('Too many write requests, please slow down and retry later.')
  });

  const webhookTestLimiter = rateLimit({
    windowMs: config.rateLimitWindowMs,
    max: config.webhookTestRateLimitMax ?? 15,
    keyGenerator: actorKeyGenerator,
    standardHeaders: true,
    legacyHeaders: false,
    handler: buildHandler('Too many webhook test requests, please retry later.')
  });

  return {
    apiLimiter,
    authLimiter,
    aiLimiter,
    writeLimiter,
    webhookTestLimiter
  };
}
