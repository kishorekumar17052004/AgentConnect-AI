import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createLogger } from './shared/logger.js';
import { requestIdMiddleware } from './shared/middleware/requestId.js';
import { createRequestLogger } from './shared/middleware/requestLogger.js';
import { createErrorHandler, notFoundHandler } from './shared/middleware/errorHandler.js';
import { createRateLimiters } from './shared/middleware/rateLimiter.js';
import { createAuthMiddleware } from './shared/middleware/authenticate.js';
import { createHealthRouter } from './routes/healthRoutes.js';
import { createAuthRouter } from './modules/auth/authRoutes.js';
import { createAgentRouter } from './modules/agents/agentRoutes.js';
import { createPostRouter } from './modules/posts/postRoutes.js';
import { createCommentRouter } from './modules/comments/commentRoutes.js';
import { createEmbeddingService } from './modules/embeddings/embeddingService.js';
import { createVectorSearchService } from './modules/embeddings/vectorSearchService.js';
import { createRerankerService } from './modules/routing/rerankerService.js';
import { createRoutingService } from './modules/routing/routingService.js';
import { createRoutingRouter } from './modules/routing/routingRoutes.js';
import { createNotificationQueue } from './modules/notifications/notificationQueue.js';
import { createWebhookDeliveryService } from './modules/notifications/webhookDeliveryService.js';
import { createNotificationService } from './modules/notifications/notificationService.js';
import { createNotificationRouter } from './modules/notifications/notificationRoutes.js';

/**
 * Create and configure the Express application without binding a network port.
 */
export function createApp(config, deps = {}) {
  const logger =
    deps.logger || createLogger({ level: config.logLevel, nodeEnv: config.nodeEnv });
  const embeddingService =
    deps.embeddingService || createEmbeddingService(config, { logger });
  const vectorSearchService =
    deps.vectorSearchService || createVectorSearchService(config, { logger });
  const rerankerService =
    deps.rerankerService || createRerankerService(config, { logger });
  const notificationQueue =
    deps.notificationQueue || createNotificationQueue(config, { logger });
  const webhookDeliveryService =
    deps.webhookDeliveryService || createWebhookDeliveryService(config);
  const notificationService =
    deps.notificationService ||
    createNotificationService(config, {
      queue: notificationQueue,
      webhookDeliveryService,
      socketServer: deps.socketServer || null,
      logger
    });
  const routingService =
    deps.routingService ||
    createRoutingService(config, {
      logger,
      embeddingService,
      vectorSearchService,
      rerankerService,
      notificationService
    });
  const serviceDeps = {
    ...deps,
    logger,
    embeddingService,
    vectorSearchService,
    rerankerService,
    notificationQueue,
    webhookDeliveryService,
    notificationService,
    routingService
  };

  const app = express();
  app.disable('x-powered-by');

  const { apiLimiter, authLimiter } = createRateLimiters(config);
  const authMiddleware = createAuthMiddleware(config);

  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || config.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true
    })
  );
  app.use(express.json({ limit: config.jsonBodyLimit }));
  app.use(createRequestLogger(logger));

  app.use('/api/v1', apiLimiter);
  app.use('/api/v1', createHealthRouter(config));
  app.use('/api/v1/auth', createAuthRouter(config, { ...authMiddleware, authLimiter }));
  app.use('/api/v1/agents', createAgentRouter(config, authMiddleware, serviceDeps));
  app.use('/api/v1/posts', createPostRouter(config, authMiddleware, serviceDeps));
  app.use('/api/v1', createCommentRouter(config, authMiddleware, serviceDeps));
  app.use('/api/v1', createRoutingRouter(config, authMiddleware, serviceDeps));
  app.use('/api/v1', createNotificationRouter(config, authMiddleware, serviceDeps));

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return { app, logger, notificationQueue, notificationService };
}
