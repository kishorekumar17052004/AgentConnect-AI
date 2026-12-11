import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { loadConfig } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { AuditLog } from '../src/models/AuditLog.js';

let mongoServer;
let baseConfig;

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await connectDatabase(mongoServer.getUri());
  await User.syncIndexes();

  baseConfig = loadConfig({
    NODE_ENV: 'test',
    PORT: '5000',
    MONGODB_URI: mongoServer.getUri(),
    CORS_ORIGIN: 'http://localhost:5173',
    LOG_LEVEL: 'silent',
    JWT_SECRET: 'test-jwt-secret-at-least-16-chars',
    AGENT_KEY_PEPPER: 'test-agent-pepper-at-least-16-chars',
    BCRYPT_ROUNDS: '4',
    RATE_LIMIT_WINDOW_MS: '60000',
    RATE_LIMIT_MAX: '200',
    AUTH_RATE_LIMIT_MAX: '50'
  });
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), AuditLog.deleteMany({})]);
});

after(async () => {
  await disconnectDatabase();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

test('User registration hashes password, rejects admin self-elevation, and rejects duplicate email', async () => {
  const { app } = createApp(baseConfig);

  const adminAttempt = await request(app).post('/api/v1/auth/register').send({
    name: 'Sneaky User',
    email: 'sneaky@example.com',
    password: 'Password123!',
    role: 'admin'
  });
  assert.equal(adminAttempt.status, 400);

  const created = await request(app).post('/api/v1/auth/register').send({
    name: 'Priya Sharma',
    email: 'Priya@Swiggy.Example',
    password: 'StrongPassword123!',
    role: 'owner'
  });

  assert.equal(created.status, 201);
  assert.equal(created.body.user.email, 'priya@swiggy.example');
  assert.equal(created.body.user.role, 'owner');
  assert.equal(created.body.user.passwordHash, undefined);
  assert.ok(created.body.accessToken);

  const dbUser = await User.findById(created.body.user.id).select('+passwordHash');
  assert.notEqual(dbUser.passwordHash, 'StrongPassword123!');

  const duplicate = await request(app).post('/api/v1/auth/register').send({
    name: 'Priya Clone',
    email: 'priya@swiggy.example',
    password: 'StrongPassword123!'
  });
  assert.equal(duplicate.status, 409);
});

test('Login succeeds with valid password and rejects invalid password or unknown email', async () => {
  const { app } = createApp(baseConfig);

  await request(app).post('/api/v1/auth/register').send({
    name: 'Rahul Verma',
    email: 'rahul@flipkart.example',
    password: 'FlipkartPass123!'
  });

  const invalidPass = await request(app).post('/api/v1/auth/login').send({
    email: 'rahul@flipkart.example',
    password: 'WrongPassword!'
  });
  assert.equal(invalidPass.status, 401);
  assert.equal(invalidPass.body.error.code, 'UNAUTHORIZED');

  const unknownEmail = await request(app).post('/api/v1/auth/login').send({
    email: 'nobody@flipkart.example',
    password: 'FlipkartPass123!'
  });
  assert.equal(unknownEmail.status, 401);

  const validLogin = await request(app).post('/api/v1/auth/login').send({
    email: 'rahul@flipkart.example',
    password: 'FlipkartPass123!'
  });
  assert.equal(validLogin.status, 200);
  assert.ok(validLogin.body.accessToken);
  assert.equal(validLogin.body.user.email, 'rahul@flipkart.example');
});

test('Protected routes reject missing/invalid JWT and logout invalidates existing token', async () => {
  const { app } = createApp(baseConfig);

  const unauth = await request(app).get('/api/v1/auth/me');
  assert.equal(unauth.status, 401);

  const badToken = await request(app)
    .get('/api/v1/auth/me')
    .set('Authorization', 'Bearer not-a-valid-jwt');
  assert.equal(badToken.status, 401);

  const reg = await request(app).post('/api/v1/auth/register').send({
    name: 'Meera Nair',
    email: 'meera@phonepe.example',
    password: 'PhonePePass123!'
  });
  const token = reg.body.accessToken;

  const meBefore = await request(app)
    .get('/api/v1/auth/me')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(meBefore.status, 200);
  assert.equal(meBefore.body.user.email, 'meera@phonepe.example');

  const logout = await request(app)
    .post('/api/v1/auth/logout')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(logout.status, 200);

  const meAfterLogout = await request(app)
    .get('/api/v1/auth/me')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(meAfterLogout.status, 401);
});

test('Auth rate limiter enforces 429 when limit is exceeded', async () => {
  const strictConfig = { ...baseConfig, authRateLimitMax: 2 };
  const { app } = createApp(strictConfig);

  await request(app).post('/api/v1/auth/login').send({
    email: 'a@example.com',
    password: 'Password123!'
  });
  await request(app).post('/api/v1/auth/login').send({
    email: 'a@example.com',
    password: 'Password123!'
  });
  const limited = await request(app).post('/api/v1/auth/login').send({
    email: 'a@example.com',
    password: 'Password123!'
  });

  assert.equal(limited.status, 429);
  assert.equal(limited.body.error.code, 'RATE_LIMITED');
});
