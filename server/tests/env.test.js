import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config/env.js';

test('loadConfig rejects missing MONGODB_URI without leaking secrets', () => {
  assert.throws(
    () => loadConfig({ NODE_ENV: 'test', PORT: '5000' }),
    /Invalid environment configuration: MONGODB_URI/
  );
});

test('loadConfig rejects invalid MONGODB_URI scheme', () => {
  assert.throws(
    () => loadConfig({ MONGODB_URI: 'http://localhost:27017/db' }),
    /MONGODB_URI must start with mongodb:\/\/ or mongodb\+srv:\/\//
  );
});

test('loadConfig applies defaults and parses comma-separated CORS origins', () => {
  const config = loadConfig({
    MONGODB_URI: 'mongodb://127.0.0.1:27017/agentconnect_test',
    CORS_ORIGIN: 'http://localhost:5173, https://console.example.com'
  });

  assert.equal(config.nodeEnv, 'development');
  assert.equal(config.port, 5000);
  assert.equal(config.logLevel, 'info');
  assert.equal(config.jsonBodyLimit, '100kb');
  assert.deepEqual(config.corsOrigins, [
    'http://localhost:5173',
    'https://console.example.com'
  ]);
});
