import { Queue, Worker } from 'bullmq';
import { AppError } from '../../shared/errors.js';
import { createTrackedRedisConnection, maskRedisUrl } from '../notifications/redisManager.js';

export const ROUTING_QUEUE_NAME = 'post-routing';

function createInMemoryRoutingQueue(
  defaultJobOptions,
  logger = null,
  { redisConfigured = false, fallbackReason = 'redis_disabled_in_env', concurrency = 3 } = {}
) {
  let processor = null;
  let failureListener = null;
  const knownJobIds = new Set();
  const pendingPromises = new Set();

  function track(promise) {
    pendingPromises.add(promise);
    promise.finally(() => pendingPromises.delete(promise));
    return promise;
  }

  async function runJobWithRetries(jobSpec) {
    const maxAttempts = jobSpec.opts.attempts || 1;
    const baseDelay = jobSpec.opts.backoff?.delay ?? 25;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const job = {
        id: jobSpec.jobId,
        name: jobSpec.name,
        data: jobSpec.data,
        attemptsMade: attempt,
        opts: jobSpec.opts
      };
      try {
        await processor(job);
        knownJobIds.delete(jobSpec.jobId);
        return;
      } catch (err) {
        if (attempt >= maxAttempts) {
          knownJobIds.delete(jobSpec.jobId);
          if (failureListener) {
            await failureListener(job, err);
          }
          return;
        }
        const delayMs = Math.min(5000, baseDelay * 2 ** (attempt - 1));
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  return {
    backend: 'in_memory',
    getDefaultJobOptions: () => defaultJobOptions,
    onJobFailed(listener) {
      failureListener = listener;
    },
    startWorker(handler) {
      processor = handler;
      return {
        close: async () => {
          processor = null;
        }
      };
    },
    async verifyConnection() {
      return {
        connected: false,
        status: 'in_memory_fallback',
        target: null,
        error: null
      };
    },
    async getHealth() {
      return {
        backend: 'in_memory',
        status: 'in_memory_fallback',
        redisConfigured,
        redisConnected: false,
        fallbackReason,
        workerActive: Boolean(processor),
        concurrency,
        pendingJobs: pendingPromises.size,
        defaultJobOptions: {
          attempts: defaultJobOptions.attempts,
          backoff: defaultJobOptions.backoff
        }
      };
    },
    async enqueue(name, data, opts = {}) {
      const mergedOpts = { ...defaultJobOptions, ...opts };
      const jobId =
        mergedOpts.jobId || `${name}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      if (knownJobIds.has(jobId)) {
        return { id: jobId, deduplicated: true };
      }
      knownJobIds.add(jobId);

      const jobSpec = { name, data, jobId, opts: mergedOpts };
      if (processor) {
        track(
          Promise.resolve()
            .then(() => runJobWithRetries(jobSpec))
            .catch((err) => {
              if (logger) {
                logger.error({ err, jobId }, 'In-memory routing job crashed');
              }
            })
        );
      }
      return { id: jobId, deduplicated: false };
    },
    async drain() {
      while (pendingPromises.size > 0) {
        await Promise.all([...pendingPromises]);
      }
    },
    async close() {
      await this.drain();
      knownJobIds.clear();
      processor = null;
    }
  };
}

/**
 * Create a BullMQ + Redis routing queue (when USE_REDIS_QUEUE=true and REDIS_URL is set)
 * or an explicit non-production in-memory fallback when USE_REDIS_QUEUE=false.
 */
export function createRoutingQueue(config, deps = {}) {
  const logger = deps.logger || null;
  const QueueClass = deps.QueueClass || Queue;
  const WorkerClass = deps.WorkerClass || Worker;

  const maxRetries = config.routingQueueMaxRetries ?? 2;
  const retryBaseDelayMs = config.routingQueueRetryBaseDelayMs ?? 500;
  const concurrency = config.routingQueueConcurrency ?? 3;

  const defaultJobOptions = {
    attempts: maxRetries + 1,
    backoff: {
      type: 'exponential',
      delay: retryBaseDelayMs
    },
    removeOnComplete: 500,
    removeOnFail: 1000
  };

  if (!config.useRedisQueue || !config.redisUrl) {
    if (config.nodeEnv === 'production') {
      throw new AppError(
        'REDIS_URL and USE_REDIS_QUEUE=true are required in production (in-memory queue fallback is disabled)',
        500,
        'REDIS_REQUIRED_IN_PRODUCTION'
      );
    }
    return createInMemoryRoutingQueue(defaultJobOptions, logger, {
      redisConfigured: Boolean(config.redisUrl),
      fallbackReason: config.queueDevFallback ? 'explicit_dev_fallback' : 'redis_disabled_in_env',
      concurrency
    });
  }

  const trackedQueueConn = deps.redisConnection
    ? {
        client: deps.redisConnection,
        getState: () => ({
          status: deps.redisConnection.status === 'ready' ? 'connected' : 'degraded',
          connected: deps.redisConnection.status === 'ready',
          target: maskRedisUrl(config.redisUrl),
          lastError: null
        }),
        verifyConnection:
          deps.verifyConnection ||
          (async () => {
            try {
              const pong = await deps.redisConnection.ping();
              return { connected: pong === 'PONG', status: pong === 'PONG' ? 'connected' : 'degraded', error: null };
            } catch (err) {
              return { connected: false, status: 'degraded', error: err.message };
            }
          })
      }
    : createTrackedRedisConnection(config.redisUrl, {
        logger,
        name: 'routing-queue',
        maxRetriesPerRequest: null,
        enableReadyCheck: false
      });

  const queue =
    deps.queue ||
    new QueueClass(ROUTING_QUEUE_NAME, {
      connection: trackedQueueConn.client,
      defaultJobOptions
    });

  let worker = null;
  let trackedWorkerConn = null;
  let failureListener = null;

  return {
    backend: 'bullmq_redis',
    queue,
    redisClient: trackedQueueConn.client,
    getDefaultJobOptions: () => defaultJobOptions,
    onJobFailed(listener) {
      failureListener = listener;
    },
    async verifyConnection(timeoutMs = 3000) {
      return trackedQueueConn.verifyConnection(timeoutMs);
    },
    async getHealth({ liveCheck = false } = {}) {
      let connState = trackedQueueConn.getState();
      if (liveCheck) {
        const verified = await trackedQueueConn.verifyConnection(2000);
        connState = {
          ...connState,
          connected: verified.connected,
          status: verified.status,
          lastError: verified.error
        };
      }

      let counts = null;
      if (connState.connected && typeof queue.getJobCounts === 'function') {
        try {
          counts = await queue.getJobCounts('waiting', 'active', 'delayed', 'failed', 'completed');
        } catch {
          counts = null;
        }
      }

      return {
        backend: 'bullmq_redis',
        status: connState.connected ? 'connected' : 'degraded',
        redisConfigured: true,
        redisConnected: Boolean(connState.connected),
        target: connState.target || maskRedisUrl(config.redisUrl),
        lastError: connState.lastError || null,
        workerActive: Boolean(worker),
        concurrency,
        counts,
        defaultJobOptions: {
          attempts: defaultJobOptions.attempts,
          backoff: defaultJobOptions.backoff
        }
      };
    },
    startWorker(handler) {
      trackedWorkerConn = deps.workerConnection
        ? { client: deps.workerConnection }
        : createTrackedRedisConnection(config.redisUrl, {
            logger,
            name: 'routing-worker',
            maxRetriesPerRequest: null,
            enableReadyCheck: false
          });

      worker =
        deps.worker ||
        new WorkerClass(
          ROUTING_QUEUE_NAME,
          async (job) => handler(job),
          {
            connection: trackedWorkerConn.client,
            concurrency
          }
        );

      if (typeof worker.on === 'function') {
        worker.on('active', (job) => {
          if (logger) {
            logger.info(
              {
                queue: ROUTING_QUEUE_NAME,
                jobId: job?.id,
                postId: job?.data?.postId,
                attempt: (job?.attemptsMade ?? 0) + 1
              },
              'Processing BullMQ routing job'
            );
          }
        });

        worker.on('completed', (job) => {
          if (logger) {
            logger.info(
              {
                queue: ROUTING_QUEUE_NAME,
                jobId: job?.id,
                postId: job?.data?.postId
              },
              'Completed BullMQ routing job'
            );
          }
        });

        worker.on('error', (err) => {
          if (logger) {
            logger.error(
              { queue: ROUTING_QUEUE_NAME, error: err?.message },
              'BullMQ routing worker error'
            );
          }
        });

        worker.on('failed', async (job, err) => {
          const maxAttempts = job?.opts?.attempts || 1;
          const exhausted = Boolean(job && job.attemptsMade >= maxAttempts);
          if (logger) {
            logger.warn(
              {
                queue: ROUTING_QUEUE_NAME,
                jobId: job?.id,
                postId: job?.data?.postId,
                attemptsMade: job?.attemptsMade,
                maxAttempts,
                exhausted,
                error: err?.message
              },
              exhausted ? 'Routing job exhausted all retries' : 'Routing job failed; scheduling exponential retry'
            );
          }
          if (exhausted && failureListener) {
            await failureListener(job, err);
          }
        });
      }

      return worker;
    },
    async enqueue(name, data, opts = {}) {
      const mergedOpts = { ...defaultJobOptions, ...opts };
      const health = await trackedQueueConn.verifyConnection(2500);
      if (!health.connected) {
        throw new AppError(
          `Routing queue unavailable: ${health.error || 'Redis disconnected'}`,
          503,
          'QUEUE_UNAVAILABLE'
        );
      }

      if (mergedOpts.jobId && typeof queue.getJob === 'function') {
        const existing = await queue.getJob(mergedOpts.jobId);
        if (existing) {
          const existingState =
            typeof existing.getState === 'function' ? await existing.getState() : 'unknown';
          if (existingState !== 'failed') {
            if (logger) {
              logger.info(
                { queue: ROUTING_QUEUE_NAME, jobId: mergedOpts.jobId, existingState },
                'Deduplicated routing queue job'
              );
            }
            return { id: existing.id, deduplicated: true };
          }
        }
      }

      try {
        const job = await queue.add(name, data, mergedOpts);
        if (logger) {
          logger.info(
            {
              queue: ROUTING_QUEUE_NAME,
              jobId: job.id,
              postId: data?.postId,
              attempts: mergedOpts.attempts
            },
            'Enqueued post routing job in BullMQ'
          );
        }
        return { id: job.id, deduplicated: false };
      } catch (err) {
        if (logger) {
          logger.error(
            { queue: ROUTING_QUEUE_NAME, jobId: mergedOpts.jobId, error: err?.message },
            'Failed to enqueue routing job in Redis'
          );
        }
        throw new AppError(
          `Routing queue enqueue failed: ${err?.message || 'Redis error'}`,
          503,
          'QUEUE_UNAVAILABLE'
        );
      }
    },
    async drain() {
      // Handled asynchronously by BullMQ workers
    },
    async close() {
      if (worker && typeof worker.close === 'function') await worker.close();
      if (typeof queue.close === 'function') await queue.close();
      if (trackedWorkerConn && !deps.workerConnection && typeof trackedWorkerConn.client.quit === 'function') {
        await trackedWorkerConn.client.quit().catch(() => {});
      }
      if (!deps.redisConnection && typeof trackedQueueConn.client.quit === 'function') {
        await trackedQueueConn.client.quit().catch(() => {});
      }
    }
  };
}
