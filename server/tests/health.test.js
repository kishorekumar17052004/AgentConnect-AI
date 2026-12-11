import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { loadConfig } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { createApp } from '../src/app.js';

let mongoServer;
let app;

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  const config = loadConfig({
    NODE_ENV: 'test',
    PORT: '5000',
    MONGODB_URI: mongoServer.getUri(),
    CORS_ORIGIN: 'http://localhost:5173',
    LOG_LEVEL: 'silent',
    JWT_SECRET: 'test-jwt-secret-at-least-16-chars',
    AGENT_KEY_PEPPER: 'test-agent-pepper-at-least-16-chars',
    BCRYPT_ROUNDS: '4'
  });

  ({ app } = createApp(config));
});

after(async () => {
  await disconnectDatabase();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

test('GET /api/v1/health reports 503 degraded before database connection', async () => {
  const res = await request(app).get('/api/v1/health');
  assert.equal(res.status, 503);
  assert.equal(res.body.status, 'degraded');
  assert.equal(res.body.database.status, 'disconnected');
  assert.ok(res.headers['x-request-id']);
});

test('GET /api/v1/health reports 200 ok after Mongoose connects to MongoDB', async () => {
  await connectDatabase(mongoServer.getUri());

  const res = await request(app)
    .get('/api/v1/health')
    .set('Origin', 'http://localhost:5173')
    .set('X-Request-Id', 'phase1-health-check');

  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
  assert.equal(res.body.service, 'agentconnect-api');
  assert.equal(res.body.database.status, 'connected');
  assert.equal(res.body.database.readyState, 1);
  assert.equal(res.headers['x-request-id'], 'phase1-health-check');
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.equal(res.headers['access-control-allow-origin'], 'http://localhost:5173');
});

test('Unknown route returns 404 standard error envelope without stack trace', async () => {
  const res = await request(app).get('/api/v1/does-not-exist');
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, 'NOT_FOUND');
  assert.ok(res.body.error.requestId);
  assert.equal(res.body.error.stack, undefined);
});
