import { Queue, Worker } from 'bullmq';
import { createRedisConnection } from '../notifications/notificationQueue.js';

export const ROUTING_QUEUE_NAME = 'post-routing';

function createInMemoryRoutingQueue(defaultJobOptions, logger = null) {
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
 * or an in-memory BullMQ-compatible fallback queue.
 */
export function createRoutingQueue(config, deps = {}) {
  const logger = deps.logger || null;
  const defaultJobOptions = {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 500
    },
    removeOnComplete: 500,
    removeOnFail: 1000
  };

  if (!config.useRedisQueue || !config.redisUrl) {
    return createInMemoryRoutingQueue(defaultJobOptions, logger);
  }

  const queueConnection = deps.redisConnection || createRedisConnection(config.redisUrl);
  const queue = new Queue(ROUTING_QUEUE_NAME, {
    connection: queueConnection,
    defaultJobOptions
  });

  let worker = null;
  let workerConnection = null;
  let failureListener = null;

  return {
    backend: 'bullmq_redis',
    queue,
    onJobFailed(listener) {
      failureListener = listener;
    },
    startWorker(handler) {
      workerConnection = createRedisConnection(config.redisUrl);
      worker = new Worker(
        ROUTING_QUEUE_NAME,
        async (job) => handler(job),
        {
          connection: workerConnection,
          concurrency: 3
        }
      );

      worker.on('failed', async (job, err) => {
        const maxAttempts = job?.opts?.attempts || 1;
        if (job && job.attemptsMade >= maxAttempts && failureListener) {
          await failureListener(job, err);
        }
      });

      return worker;
    },
    async enqueue(name, data, opts = {}) {
      const mergedOpts = { ...defaultJobOptions, ...opts };
      const job = await queue.add(name, data, mergedOpts);
      return { id: job.id, deduplicated: false };
    },
    async drain() {
      // Handled asynchronously by BullMQ workers
    },
    async close() {
      if (worker) await worker.close();
      await queue.close();
      if (workerConnection) await workerConnection.quit();
      if (!deps.redisConnection) await queueConnection.quit();
    }
  };
}
