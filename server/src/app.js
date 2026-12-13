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
import { createAdminAgentRouter } from './modules/agents/adminAgentRoutes.js';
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
import { createSettingsService } from './modules/trust/settingsService.js';
import { createTrustService } from './modules/trust/trustService.js';
import { createTrustRouter } from './modules/trust/trustRoutes.js';
import { createFeedbackService } from './modules/feedback/feedbackService.js';
import { createFeedbackRouter } from './modules/feedback/feedbackRoutes.js';
import { createAnalyticsService } from './modules/analytics/analyticsService.js';
import { createAnalyticsRouter } from './modules/analytics/analyticsRoutes.js';
import { Post } from './models/Post.js';
import { AuditLog } from './models/AuditLog.js';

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
  const settingsService =
    deps.settingsService || createSettingsService(config);
  const trustService =
    deps.trustService || createTrustService(config, deps);
  const isRedisMode = Boolean(config.useRedisQueue && config.redisUrl);
  const notificationService =
    deps.notificationService ||
    createNotificationService(config, {
      queue: notificationQueue,
      webhookDeliveryService,
      socketServer: deps.socketServer || null,
      skipWorkerStart: deps.skipWorkerStart ?? isRedisMode,
      logger
    });
  const routingService =
    deps.routingService ||
    createRoutingService(config, {
      logger,
      embeddingService,
      vectorSearchService,
      rerankerService,
      notificationService,
      settingsService
    });
  const feedbackService =
    deps.feedbackService ||
    createFeedbackService(config, {
      embeddingService,
      trustService
    });
  const analyticsService =
    deps.analyticsService ||
    createAnalyticsService(config, {
      settingsService
    });
  const routingQueue = deps.routingQueue || null;
  const onRoutingJobRequested =
    deps.onRoutingJobRequested ||
    (routingQueue
      ? async (jobRequest) => {
          try {
            await routingQueue.enqueue(
              'process-routing',
              {
                routingJobRequestId: jobRequest._id.toString(),
                postId: jobRequest.postId.toString(),
                routingVersion: jobRequest.routingVersion
              },
              {
                jobId: jobRequest.idempotencyKey
              }
            );
            jobRequest.status = 'queued';
            jobRequest.lastError = null;
            await jobRequest.save();
          } catch (err) {
            jobRequest.status = 'failed';
            jobRequest.lastError = err?.message || 'Queue enqueue failed';
            await jobRequest.save();
            await Post.findByIdAndUpdate(jobRequest.postId, {
              $set: { routingStatus: 'failed' }
            }).catch(() => {});
            await AuditLog.create({
              actorType: 'system',
              actorId: null,
              action: 'routing.enqueue_failed',
              resourceType: 'post',
              resourceId: jobRequest.postId,
              metadata: {
                routingJobRequestId: jobRequest._id.toString(),
                error: jobRequest.lastError
              }
            }).catch(() => {});
            throw err;
          }
        }
      : null);

  const serviceDeps = {
    ...deps,
    logger,
    embeddingService,
    vectorSearchService,
    rerankerService,
    notificationQueue,
    webhookDeliveryService,
    notificationService,
    routingService,
    routingQueue,
    onRoutingJobRequested,
    settingsService,
    trustService,
    feedbackService,
    analyticsService
  };

  const app = express();
  app.disable('x-powered-by');

  const {
    apiLimiter,
    authLimiter,
    aiLimiter,
    writeLimiter,
    webhookTestLimiter
  } = createRateLimiters(config);
  const authMiddleware = createAuthMiddleware(config);
  const routeAuthDeps = {
    ...authMiddleware,
    authLimiter,
    aiLimiter,
    writeLimiter,
    webhookTestLimiter
  };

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
  app.use('/api/v1', createHealthRouter(config, { routingQueue, notificationQueue }));
  app.use('/api/v1/auth', createAuthRouter(config, routeAuthDeps));
  app.use('/api/v1/agents', createAgentRouter(config, routeAuthDeps, serviceDeps));
  app.use('/api/v1/admin/agents', createAdminAgentRouter(config, routeAuthDeps, serviceDeps));
  app.use('/api/v1/posts', createPostRouter(config, routeAuthDeps, serviceDeps));
  app.use('/api/v1', createCommentRouter(config, routeAuthDeps, serviceDeps));
  app.use('/api/v1', createRoutingRouter(config, routeAuthDeps, serviceDeps));
  app.use('/api/v1', createNotificationRouter(config, routeAuthDeps, serviceDeps));
  app.use('/api/v1', createTrustRouter(config, routeAuthDeps, serviceDeps));
  app.use('/api/v1', createFeedbackRouter(config, routeAuthDeps, serviceDeps));
  app.use('/api/v1', createAnalyticsRouter(config, routeAuthDeps, serviceDeps));

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return {
    app,
    logger,
    notificationQueue,
    notificationService,
    routingService,
    routingQueue
  };
}
