import IORedis from 'ioredis';

export const WORKER_HEARTBEAT_KEY = 'agentconnect:worker:heartbeat';
export const SOCKET_EVENTS_CHANNEL = 'agentconnect:socket_events';

/**
 * Strip username/password credentials from Redis URLs before logging or returning health metadata.
 */
export function maskRedisUrl(redisUrl) {
  if (!redisUrl) return null;
  try {
    const parsed = new URL(redisUrl);
    if (parsed.password) parsed.password = '***';
    if (parsed.username) parsed.username = '***';
    return parsed.toString();
  } catch {
    return 'redis://***';
  }
}

/**
 * Create a tracked IORedis client configured cleanly for BullMQ queues, workers, or pub/sub.
 */
export function createTrackedRedisConnection(
  redisUrl,
  {
    logger = null,
    name = 'redis',
    maxRetriesPerRequest = null,
    enableReadyCheck = false,
    enableOfflineQueue = true,
    connectTimeout = 5000
  } = {}
) {
  const client = new IORedis(redisUrl, {
    maxRetriesPerRequest,
    enableReadyCheck,
    enableOfflineQueue,
    connectTimeout,
    retryStrategy: (times) => Math.min(times * 500, 5000)
  });

  const state = {
    name,
    target: maskRedisUrl(redisUrl),
    status: 'connecting',
    connected: false,
    lastError: null,
    lastConnectedAt: null,
    lastCheckedAt: null
  };

  let lastLoggedError = null;

  client.on('ready', () => {
    state.status = 'connected';
    state.connected = true;
    state.lastError = null;
    state.lastConnectedAt = new Date().toISOString();
    state.lastCheckedAt = state.lastConnectedAt;
    lastLoggedError = null;
    if (logger) {
      logger.info({ redisClient: name, target: state.target }, 'Redis connection ready');
    }
  });

  client.on('reconnecting', () => {
    state.status = 'reconnecting';
    state.connected = false;
  });

  client.on('close', () => {
    state.connected = false;
    if (state.status !== 'closed') {
      state.status = 'degraded';
    }
  });

  client.on('end', () => {
    state.connected = false;
    state.status = 'closed';
  });

  client.on('error', (err) => {
    const msg = err?.message || 'Redis connection error';
    state.connected = false;
    state.status = 'degraded';
    state.lastError = msg;
    state.lastCheckedAt = new Date().toISOString();
    if (logger && lastLoggedError !== msg) {
      lastLoggedError = msg;
      logger.error({ redisClient: name, target: state.target, error: msg }, 'Redis connection failure');
    }
  });

  return {
    client,
    getState: () => ({ ...state }),
    async verifyConnection(timeoutMs = 3000) {
      state.lastCheckedAt = new Date().toISOString();
      try {
        const pong = await Promise.race([
          client.ping(),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error(`Redis PING timed out after ${timeoutMs}ms`)), timeoutMs)
          )
        ]);
        if (pong !== 'PONG') {
          throw new Error(`Unexpected Redis PING response: ${pong}`);
        }
        state.status = 'connected';
        state.connected = true;
        state.lastError = null;
        state.lastConnectedAt = new Date().toISOString();
        return { connected: true, status: 'connected', target: state.target, error: null };
      } catch (err) {
        const msg = err?.message || 'Redis PING failed';
        state.status = 'degraded';
        state.connected = false;
        state.lastError = msg;
        if (logger) {
          logger.error({ redisClient: name, target: state.target, error: msg }, 'Redis health check failed');
        }
        return { connected: false, status: 'degraded', target: state.target, error: msg };
      }
    }
  };
}

/**
 * Periodically publish standalone worker heartbeat to Redis so /api/v1/health reports real worker state.
 */
export function startWorkerHeartbeat(client, metadata = {}, logger = null) {
  const startedAt = new Date().toISOString();
  let stopped = false;

  const writeBeat = async () => {
    if (stopped) return;
    try {
      const payload = JSON.stringify({
        pid: process.pid,
        startedAt,
        updatedAt: new Date().toISOString(),
        ...metadata
      });
      await client.set(WORKER_HEARTBEAT_KEY, payload, 'PX', 30000);
    } catch (err) {
      if (logger) {
        logger.warn({ error: err?.message }, 'Failed to refresh worker heartbeat in Redis');
      }
    }
  };

  writeBeat();
  const timer = setInterval(writeBeat, 10000);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  return {
    async stop() {
      stopped = true;
      clearInterval(timer);
      try {
        await client.del(WORKER_HEARTBEAT_KEY);
      } catch {
        // Ignore cleanup failure during Redis disconnect shutdown
      }
    }
  };
}

/**
 * Read current standalone worker heartbeat metadata from Redis.
 */
export async function readWorkerHeartbeat(client) {
  if (!client) {
    return { status: 'unknown', active: false };
  }
  try {
    const raw = await Promise.race([
      client.get(WORKER_HEARTBEAT_KEY),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Heartbeat lookup timed out')), 1500))
    ]);
    if (!raw) {
      return { status: 'offline', active: false };
    }
    const parsed = JSON.parse(raw);
    return {
      status: 'active',
      active: true,
      ...parsed
    };
  } catch (err) {
    return {
      status: 'degraded',
      active: false,
      error: err?.message || 'Unable to read worker heartbeat'
    };
  }
}

/**
 * Cross-process Socket.IO event bridge over Redis pub/sub between worker.js and server.js.
 */
export async function publishSocketEvent(pubClient, payload) {
  if (!pubClient) return false;
  await pubClient.publish(SOCKET_EVENTS_CHANNEL, JSON.stringify(payload));
  return true;
}

export async function subscribeSocketEvents(subClient, socketServer, logger = null) {
  if (!subClient || !socketServer) return () => {};

  const onMessage = (channel, rawMessage) => {
    if (channel !== SOCKET_EVENTS_CHANNEL) return;
    try {
      const parsed = JSON.parse(rawMessage);
      if (parsed?.userId && parsed?.event) {
        socketServer.emitToUser(parsed.userId, parsed.event, parsed.data);
      }
    } catch (err) {
      if (logger) {
        logger.warn({ error: err?.message }, 'Failed to process Redis socket bridge message');
      }
    }
  };

  subClient.on('message', onMessage);
  await subClient.subscribe(SOCKET_EVENTS_CHANNEL);

  return async () => {
    subClient.off('message', onMessage);
    try {
      await subClient.unsubscribe(SOCKET_EVENTS_CHANNEL);
    } catch {
      // Ignore during shutdown
    }
  };
}
