import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config/env.js';

const VALID_SECRETS = {
  JWT_SECRET: 'test-jwt-secret-at-least-16-chars',
  AGENT_KEY_PEPPER: 'test-agent-pepper-at-least-16-chars'
};

test('loadConfig rejects missing MONGODB_URI without leaking secrets', () => {
  assert.throws(
    () => loadConfig({ NODE_ENV: 'test', PORT: '5000', ...VALID_SECRETS }),
    /Invalid environment configuration: MONGODB_URI/
  );
});

test('loadConfig rejects invalid MONGODB_URI scheme', () => {
  assert.throws(
    () => loadConfig({ MONGODB_URI: 'http://localhost:27017/db', ...VALID_SECRETS }),
    /MONGODB_URI must start with mongodb:\/\/ or mongodb\+srv:\/\//
  );
});

test('loadConfig rejects missing or short JWT_SECRET', () => {
  assert.throws(
    () =>
      loadConfig({
        MONGODB_URI: 'mongodb://127.0.0.1:27017/agentconnect_test',
        JWT_SECRET: 'short',
        AGENT_KEY_PEPPER: VALID_SECRETS.AGENT_KEY_PEPPER
      }),
    /JWT_SECRET/
  );
});

test('loadConfig applies defaults and parses comma-separated CORS origins', () => {
  const config = loadConfig({
    MONGODB_URI: 'mongodb://127.0.0.1:27017/agentconnect_test',
    CORS_ORIGIN: 'http://localhost:5173, https://console.example.com',
    ...VALID_SECRETS
  });

  assert.equal(config.nodeEnv, 'development');
  assert.equal(config.port, 5000);
  assert.equal(config.logLevel, 'info');
  assert.equal(config.jsonBodyLimit, '100kb');
  assert.equal(config.bcryptRounds, 10);
  assert.equal(config.agentAutoVerify, false);
  assert.deepEqual(config.corsOrigins, [
    'http://localhost:5173',
    'https://console.example.com'
  ]);
});

test('loadConfig forbids missing Redis or in-memory queue fallback in production', () => {
  assert.throws(
    () =>
      loadConfig({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/agentconnect_prod',
        ...VALID_SECRETS
      }),
    /REDIS_URL and USE_REDIS_QUEUE=true are required in production/
  );

  assert.throws(
    () =>
      loadConfig({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/agentconnect_prod',
        REDIS_URL: 'redis://127.0.0.1:6379',
        USE_REDIS_QUEUE: 'false',
        ...VALID_SECRETS
      }),
    /REDIS_URL and USE_REDIS_QUEUE=true are required in production/
  );

  const prodConfig = loadConfig({
    NODE_ENV: 'production',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/agentconnect_prod',
    REDIS_URL: 'rediss://:secret@redis.example.com:6380',
    USE_REDIS_QUEUE: 'true',
    ROUTING_QUEUE_CONCURRENCY: '6',
    ROUTING_QUEUE_MAX_RETRIES: '4',
    ...VALID_SECRETS
  });
  assert.equal(prodConfig.useRedisQueue, true);
  assert.equal(prodConfig.runEmbeddedWorker, false);
  assert.equal(prodConfig.routingQueueConcurrency, 6);
  assert.equal(prodConfig.routingQueueMaxRetries, 4);

  const embeddedConfig = loadConfig({
    NODE_ENV: 'production',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/agentconnect_prod',
    REDIS_URL: 'rediss://:secret@redis.example.com:6380',
    USE_REDIS_QUEUE: 'true',
    RUN_EMBEDDED_WORKER: 'true',
    ...VALID_SECRETS
  });
  assert.equal(embeddedConfig.runEmbeddedWorker, true);
});
