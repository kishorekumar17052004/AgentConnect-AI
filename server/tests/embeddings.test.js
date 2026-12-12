import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config/env.js';
import { createEmbeddingService } from '../src/modules/embeddings/embeddingService.js';
import {
  EmbeddingConfigError,
  EmbeddingProviderError,
  EmbeddingValidationError,
  IncompatibleEmbeddingError
} from '../src/modules/embeddings/embeddingErrors.js';
import {
  assertCompatibleEmbeddings,
  cosineSimilarity,
  normalizedCosineScore,
  validateVector
} from '../src/modules/embeddings/vectorMath.js';

const BASE_ENV = {
  NODE_ENV: 'test',
  PORT: '5000',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/agentconnect_test',
  JWT_SECRET: 'test-jwt-secret-at-least-16-chars',
  AGENT_KEY_PEPPER: 'test-agent-pepper-at-least-16-chars'
};

function makeUnitVector(dimensions, activeIndex = 0) {
  const vec = new Array(dimensions).fill(0);
  vec[activeIndex] = 1;
  return vec;
}

test('loadConfig parses embedding and vector search configuration with safe defaults', () => {
  const config = loadConfig({
    ...BASE_ENV,
    EMBEDDING_PROVIDER: 'gemini',
    EMBEDDING_API_KEY: 'test-key-value',
    EMBEDDING_MODEL: 'gemini-embedding-001',
    EMBEDDING_VERSION: '2025-05',
    EMBEDDING_DIMENSIONS: '768',
    EMBEDDING_TIMEOUT_MS: '8000',
    EMBEDDING_MAX_RETRIES: '2',
    VECTOR_SEARCH_INDEX_NAME: 'custom_agent_vec_idx',
    VECTOR_SEARCH_TOP_K: '15',
    VECTOR_SEARCH_NUM_CANDIDATES: '150'
  });

  assert.equal(config.embeddingProvider, 'gemini');
  assert.equal(config.embeddingApiKey, 'test-key-value');
  assert.equal(config.embeddingModel, 'gemini-embedding-001');
  assert.equal(config.embeddingVersion, '2025-05');
  assert.equal(config.embeddingDimensions, 768);
  assert.equal(config.embeddingTimeoutMs, 8000);
  assert.equal(config.embeddingMaxRetries, 2);
  assert.equal(config.vectorSearchIndexName, 'custom_agent_vec_idx');
  assert.equal(config.vectorSearchTopK, 15);
  assert.equal(config.vectorSearchNumCandidates, 150);
});

test('vectorMath validates dimensions, rejects malformed/zero vectors, and computes cosine similarity', () => {
  assert.throws(() => validateVector([], 4), EmbeddingValidationError);
  assert.throws(() => validateVector([1, 2, 3], 4), EmbeddingValidationError);
  assert.throws(() => validateVector([1, Number.NaN, 0, 0], 4), EmbeddingValidationError);
  assert.throws(() => validateVector([0, 0, 0, 0], 4), EmbeddingValidationError);

  const v1 = validateVector([1, 0, 0, 0], 4);
  const v2 = validateVector([1, 0, 0, 0], 4);
  const v3 = validateVector([0, 1, 0, 0], 4);
  const v4 = validateVector([-1, 0, 0, 0], 4);

  assert.equal(cosineSimilarity(v1, v2), 1);
  assert.equal(cosineSimilarity(v1, v3), 0);
  assert.equal(cosineSimilarity(v1, v4), -1);
  assert.equal(normalizedCosineScore(1), 1);
  assert.equal(normalizedCosineScore(0), 0.5);
  assert.equal(normalizedCosineScore(-1), 0);
});

test('assertCompatibleEmbeddings never allows comparing embeddings from incompatible models', () => {
  const base = {
    embeddingProvider: 'openai',
    embeddingModel: 'text-embedding-3-small',
    embeddingVersion: 'v1',
    embeddingDimensions: 1536
  };

  assert.doesNotThrow(() => assertCompatibleEmbeddings(base, { ...base }));

  assert.throws(
    () =>
      assertCompatibleEmbeddings(base, {
        ...base,
        embeddingProvider: 'gemini'
      }),
    IncompatibleEmbeddingError
  );

  assert.throws(
    () =>
      assertCompatibleEmbeddings(base, {
        ...base,
        embeddingModel: 'text-embedding-3-large'
      }),
    IncompatibleEmbeddingError
  );

  assert.throws(
    () =>
      assertCompatibleEmbeddings(base, {
        ...base,
        embeddingVersion: 'v2'
      }),
    IncompatibleEmbeddingError
  );

  assert.throws(
    () =>
      assertCompatibleEmbeddings(base, {
        ...base,
        embeddingDimensions: 768
      }),
    IncompatibleEmbeddingError
  );

  assert.throws(
    () => cosineSimilarity([1, 0], [1, 0], base, { ...base, embeddingModel: 'other' }),
    IncompatibleEmbeddingError
  );
});

test('EmbeddingService rejects missing API key without leaking secrets', async () => {
  const config = loadConfig({
    ...BASE_ENV,
    EMBEDDING_PROVIDER: 'openai',
    EMBEDDING_API_KEY: '',
    EMBEDDING_DIMENSIONS: '4'
  });

  const service = createEmbeddingService(config);
  assert.equal(service.isConfigured(), false);

  await assert.rejects(
    () => service.embedText('B2B SaaS procurement and cloud security partnerships'),
    (err) => err instanceof EmbeddingConfigError && err.code === 'MISSING_API_KEY'
  );
});

test('EmbeddingService generates embeddings across openai, gemini, and voyage adapters', async () => {
  // OpenAI
  let capturedOpenAI = null;
  const openaiConfig = loadConfig({
    ...BASE_ENV,
    EMBEDDING_PROVIDER: 'openai',
    EMBEDDING_API_KEY: 'sk-test-openai',
    EMBEDDING_MODEL: 'text-embedding-3-small',
    EMBEDDING_VERSION: 'v1',
    EMBEDDING_DIMENSIONS: '4'
  });
  const openaiService = createEmbeddingService(openaiConfig, {
    fetchImpl: async (url, init) => {
      capturedOpenAI = { url, init, body: JSON.parse(init.body) };
      return new Response(
        JSON.stringify({ data: [{ embedding: [0.6, 0.8, 0, 0] }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
  });

  const openaiResult = await openaiService.embedText('Food delivery UPI cashback');
  assert.equal(capturedOpenAI.url, 'https://api.openai.com/v1/embeddings');
  assert.equal(capturedOpenAI.init.headers.Authorization, 'Bearer sk-test-openai');
  assert.equal(capturedOpenAI.body.model, 'text-embedding-3-small');
  assert.equal(capturedOpenAI.body.dimensions, 4);
  assert.equal(openaiResult.provider, 'openai');
  assert.equal(openaiResult.model, 'text-embedding-3-small');
  assert.equal(openaiResult.version, 'v1');
  assert.equal(openaiResult.dimensions, 4);
  assert.deepEqual(openaiResult.vector, [0.6, 0.8, 0, 0]);
  assert.ok(openaiResult.generatedAt instanceof Date);

  // Gemini
  let capturedGemini = null;
  const geminiConfig = loadConfig({
    ...BASE_ENV,
    EMBEDDING_PROVIDER: 'gemini',
    EMBEDDING_API_KEY: 'gm-test-key',
    EMBEDDING_MODEL: 'gemini-embedding-001',
    EMBEDDING_VERSION: 'v1',
    EMBEDDING_DIMENSIONS: '4'
  });
  const geminiService = createEmbeddingService(geminiConfig, {
    fetchImpl: async (url, init) => {
      capturedGemini = { url, init, body: JSON.parse(init.body) };
      return new Response(
        JSON.stringify({ embedding: { values: [0.5, 0.5, 0.5, 0.5] } }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
  });

  const geminiResult = await geminiService.embedText('Logistics cold-chain telemetry');
  assert.match(capturedGemini.url, /models\/gemini-embedding-001:embedContent$/);
  assert.equal(capturedGemini.init.headers['x-goog-api-key'], 'gm-test-key');
  assert.equal(capturedGemini.body.outputDimensionality, 4);
  assert.equal(geminiResult.provider, 'gemini');
  assert.equal(geminiResult.vector.length, 4);

  // Voyage
  let capturedVoyage = null;
  const voyageConfig = loadConfig({
    ...BASE_ENV,
    EMBEDDING_PROVIDER: 'voyage',
    EMBEDDING_API_KEY: 'vy-test-key',
    EMBEDDING_MODEL: 'voyage-3',
    EMBEDDING_VERSION: 'v1',
    EMBEDDING_DIMENSIONS: '4'
  });
  const voyageService = createEmbeddingService(voyageConfig, {
    fetchImpl: async (url, init) => {
      capturedVoyage = { url, init, body: JSON.parse(init.body) };
      return new Response(
        JSON.stringify({ data: [{ embedding: [1, 0, 0, 0] }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
  });

  const voyageResult = await voyageService.embedText('Enterprise procurement RFP');
  assert.equal(capturedVoyage.url, 'https://api.voyageai.com/v1/embeddings');
  assert.equal(capturedVoyage.init.headers.Authorization, 'Bearer vy-test-key');
  assert.equal(capturedVoyage.body.output_dimension, 4);
  assert.equal(voyageResult.provider, 'voyage');
  assert.equal(voyageResult.vector.length, 4);
});

test('EmbeddingService rejects dimension mismatch returned by provider', async () => {
  const config = loadConfig({
    ...BASE_ENV,
    EMBEDDING_PROVIDER: 'openai',
    EMBEDDING_API_KEY: 'sk-test-openai',
    EMBEDDING_DIMENSIONS: '8'
  });

  const service = createEmbeddingService(config, {
    fetchImpl: async () =>
      new Response(JSON.stringify({ data: [{ embedding: makeUnitVector(4) }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
  });

  await assert.rejects(
    () => service.embedText('Test dimension mismatch'),
    (err) => err instanceof EmbeddingValidationError && err.code === 'EMBEDDING_DIMENSION_MISMATCH'
  );
});

test('EmbeddingService retries retryable errors (429/503) and fails fast on 401', async () => {
  let attempts = 0;
  const config = loadConfig({
    ...BASE_ENV,
    EMBEDDING_PROVIDER: 'openai',
    EMBEDDING_API_KEY: 'sk-test-openai',
    EMBEDDING_DIMENSIONS: '4',
    EMBEDDING_MAX_RETRIES: '2',
    EMBEDDING_RETRY_BASE_DELAY_MS: '10'
  });

  const retryService = createEmbeddingService(config, {
    sleepImpl: async () => {},
    fetchImpl: async () => {
      attempts += 1;
      if (attempts === 1) {
        return new Response(JSON.stringify({ error: { message: 'Rate limited' } }), {
          status: 429,
          headers: { 'retry-after': '0' }
        });
      }
      if (attempts === 2) {
        return new Response(JSON.stringify({ error: { message: 'Temporary outage' } }), {
          status: 503
        });
      }
      return new Response(JSON.stringify({ data: [{ embedding: makeUnitVector(4) }] }), {
        status: 200
      });
    }
  });

  const res = await retryService.embedText('Retryable transient error recovery');
  assert.equal(attempts, 3);
  assert.equal(res.vector.length, 4);

  let authAttempts = 0;
  const authFailService = createEmbeddingService(config, {
    sleepImpl: async () => {},
    fetchImpl: async () => {
      authAttempts += 1;
      return new Response(JSON.stringify({ error: { message: 'Invalid API key' } }), {
        status: 401
      });
    }
  });

  await assert.rejects(
    () => authFailService.embedText('Unauthorized check'),
    (err) =>
      err instanceof EmbeddingProviderError &&
      err.code === 'EMBEDDING_AUTH_FAILED' &&
      err.retryable === false
  );
  assert.equal(authAttempts, 1);
});

test('EmbeddingService aborts on provider timeout, retries, and throws EMBEDDING_TIMEOUT', async () => {
  let attempts = 0;
  const config = loadConfig({
    ...BASE_ENV,
    EMBEDDING_PROVIDER: 'openai',
    EMBEDDING_API_KEY: 'sk-test-openai',
    EMBEDDING_DIMENSIONS: '4',
    EMBEDDING_TIMEOUT_MS: '100',
    EMBEDDING_MAX_RETRIES: '1',
    EMBEDDING_RETRY_BASE_DELAY_MS: '10'
  });

  const timeoutService = createEmbeddingService(config, {
    sleepImpl: async () => {},
    fetchImpl: (_url, init) => {
      attempts += 1;
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          const abortErr = new Error('The operation was aborted');
          abortErr.name = 'AbortError';
          reject(abortErr);
        });
      });
    }
  });

  await assert.rejects(
    () => timeoutService.embedText('Timeout scenario'),
    (err) =>
      err instanceof EmbeddingProviderError &&
      err.code === 'EMBEDDING_TIMEOUT' &&
      err.statusCode === 504 &&
      err.retryable === true
  );
  assert.equal(attempts, 2);
});
