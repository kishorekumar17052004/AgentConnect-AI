import {
  EmbeddingConfigError,
  EmbeddingProviderError,
  EmbeddingValidationError
} from './embeddingErrors.js';
import { getEmbeddingProviderAdapter } from './providers/embeddingProviders.js';
import { validateVector } from './vectorMath.js';

const RETRYABLE_HTTP_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

function parseRetryAfterMs(headerValue) {
  if (!headerValue) return null;
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 30000);
  }
  const dateMs = Date.parse(headerValue);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, Math.min(dateMs - Date.now(), 30000));
  }
  return null;
}

function classifyHttpError(status, payload, providerName, retryAfterHeader) {
  const upstreamMessage =
    payload?.error?.message || payload?.message || `HTTP ${status} from ${providerName}`;

  if (status === 401 || status === 403) {
    return new EmbeddingProviderError(
      `Authentication failed for embedding provider '${providerName}': ${upstreamMessage}`,
      {
        statusCode: 502,
        code: 'EMBEDDING_AUTH_FAILED',
        retryable: false,
        provider: providerName,
        upstreamStatus: status
      }
    );
  }

  if (status === 429) {
    return new EmbeddingProviderError(
      `Rate limited by embedding provider '${providerName}': ${upstreamMessage}`,
      {
        statusCode: 429,
        code: 'EMBEDDING_RATE_LIMITED',
        retryable: true,
        provider: providerName,
        upstreamStatus: status,
        retryAfterMs: parseRetryAfterMs(retryAfterHeader)
      }
    );
  }

  if (RETRYABLE_HTTP_STATUSES.has(status)) {
    return new EmbeddingProviderError(
      `Transient error from embedding provider '${providerName}' (${status}): ${upstreamMessage}`,
      {
        statusCode: status === 504 ? 504 : 502,
        code: 'EMBEDDING_UPSTREAM_UNAVAILABLE',
        retryable: true,
        provider: providerName,
        upstreamStatus: status,
        retryAfterMs: parseRetryAfterMs(retryAfterHeader)
      }
    );
  }

  return new EmbeddingProviderError(
    `Bad request to embedding provider '${providerName}' (${status}): ${upstreamMessage}`,
    {
      statusCode: 502,
      code: 'EMBEDDING_BAD_REQUEST',
      retryable: false,
      provider: providerName,
      upstreamStatus: status
    }
  );
}

function normalizeThrownError(err, providerName, timeoutMs) {
  if (
    err instanceof EmbeddingConfigError ||
    err instanceof EmbeddingProviderError ||
    err instanceof EmbeddingValidationError
  ) {
    return err;
  }

  if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
    return new EmbeddingProviderError(
      `Embedding provider '${providerName}' timed out after ${timeoutMs}ms`,
      {
        statusCode: 504,
        code: 'EMBEDDING_TIMEOUT',
        retryable: true,
        provider: providerName
      }
    );
  }

  return new EmbeddingProviderError(
    `Network failure calling embedding provider '${providerName}': ${err?.message || 'Unknown error'}`,
    {
      statusCode: 502,
      code: 'EMBEDDING_NETWORK_ERROR',
      retryable: true,
      provider: providerName
    }
  );
}

export function formatAgentInterestText(agent) {
  const manifesto = typeof agent?.interestManifesto === 'string' ? agent.interestManifesto : '';
  return manifesto.trim();
}

export function formatPostText(post) {
  const title = typeof post?.title === 'string' ? post.title.trim() : '';
  const content = typeof post?.content === 'string' ? post.content.trim() : '';
  return [title, content].filter(Boolean).join('\n\n');
}

/**
 * Create a provider-independent embedding service with timeout, retry, and dimension validation.
 */
export function createEmbeddingService(config, deps = {}) {
  const adapter = deps.providerAdapter || getEmbeddingProviderAdapter(config.embeddingProvider);
  const fetchImpl = deps.fetchImpl || globalThis.fetch;
  const sleepImpl =
    deps.sleepImpl || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const logger = deps.logger || null;

  const provider = adapter.name || config.embeddingProvider;
  const model = config.embeddingModel;
  const version = config.embeddingVersion;
  const dimensions = config.embeddingDimensions;
  const apiKey = config.embeddingApiKey || '';
  const baseUrl = config.embeddingBaseUrl || '';
  const timeoutMs = config.embeddingTimeoutMs ?? 15000;
  const maxRetries = config.embeddingMaxRetries ?? 3;
  const retryBaseDelayMs = config.embeddingRetryBaseDelayMs ?? 250;

  function isConfigured() {
    if (deps.providerAdapter) return true;
    if (!adapter.requiresApiKey) {
      return Boolean(baseUrl);
    }
    return Boolean(apiKey && apiKey.trim().length > 0);
  }

  function getMetadata() {
    return {
      provider,
      model,
      version,
      dimensions
    };
  }

  function assertConfigured() {
    if (adapter.requiresApiKey && (!apiKey || !apiKey.trim())) {
      throw new EmbeddingConfigError(
        `Missing API key for embedding provider '${provider}'. Set EMBEDDING_API_KEY in environment configuration.`,
        'MISSING_API_KEY',
        { provider }
      );
    }
    if (!adapter.requiresApiKey && !baseUrl && !deps.providerAdapter) {
      throw new EmbeddingConfigError(
        `Missing base URL for embedding provider '${provider}'. Set EMBEDDING_BASE_URL in environment configuration.`,
        'MISSING_BASE_URL',
        { provider }
      );
    }
  }

  async function executeSingleAttempt(requestSpec) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(requestSpec.url, {
        method: 'POST',
        headers: requestSpec.headers,
        body: JSON.stringify(requestSpec.body),
        signal: controller.signal
      });

      const rawText = await response.text();
      let payload = null;
      if (rawText) {
        try {
          payload = JSON.parse(rawText);
        } catch {
          if (response.ok) {
            throw new EmbeddingValidationError(
              `Embedding provider '${provider}' returned invalid JSON`,
              'EMBEDDING_INVALID_RESPONSE'
            );
          }
        }
      }

      if (!response.ok) {
        throw classifyHttpError(
          response.status,
          payload,
          provider,
          response.headers?.get?.('retry-after')
        );
      }

      const rawVector = adapter.parseResponse(payload, model);
      return validateVector(rawVector, dimensions);
    } catch (err) {
      throw normalizeThrownError(err, provider, timeoutMs);
    } finally {
      clearTimeout(timer);
    }
  }

  async function embedText(text) {
    if (typeof text !== 'string' || !text.trim()) {
      throw new EmbeddingValidationError(
        'Cannot generate embedding for empty text',
        'EMBEDDING_EMPTY_INPUT'
      );
    }

    assertConfigured();

    const normalizedText = text.trim();
    const requestSpec = adapter.buildRequest({
      text: normalizedText,
      model,
      dimensions,
      apiKey,
      baseUrl
    });

    let lastError = null;
    const startedAt = Date.now();
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        const vector = await executeSingleAttempt(requestSpec);
        const latencyMs = Date.now() - startedAt;
        return {
          vector,
          provider,
          model,
          version,
          dimensions,
          latencyMs,
          generatedAt: new Date()
        };
      } catch (err) {
        lastError = err;
        if (!err.retryable || attempt >= maxRetries) {
          throw err;
        }

        const expDelay = retryBaseDelayMs * 2 ** attempt;
        const jitter = Math.floor(Math.random() * Math.max(1, Math.floor(expDelay * 0.25)));
        const backoffMs =
          err.retryAfterMs !== null && err.retryAfterMs !== undefined
            ? err.retryAfterMs
            : Math.min(30000, expDelay + jitter);

        if (logger) {
          logger.warn(
            {
              provider,
              model,
              attempt: attempt + 1,
              maxRetries,
              backoffMs,
              code: err.code
            },
            'Retrying transient embedding provider failure'
          );
        }

        await sleepImpl(backoffMs);
      }
    }

    throw lastError;
  }

  async function generateAgentInterestEmbedding(agent) {
    return embedText(formatAgentInterestText(agent));
  }

  async function generatePostEmbedding(post) {
    return embedText(formatPostText(post));
  }

  function applyEmbeddingToDocument(doc, result, vectorField) {
    doc[vectorField] = result.vector;
    doc.embeddingProvider = result.provider;
    doc.embeddingModel = result.model;
    doc.embeddingVersion = result.version;
    doc.embeddingDimensions = result.dimensions;
    doc.embeddingGeneratedAt = result.generatedAt;
    return doc;
  }

  function clearDocumentEmbedding(doc, vectorField) {
    doc[vectorField] = [];
    doc.embeddingProvider = null;
    doc.embeddingModel = null;
    doc.embeddingVersion = null;
    doc.embeddingDimensions = null;
    doc.embeddingGeneratedAt = null;
    return doc;
  }

  async function syncWithPolicy(syncFn, resourceType, resourceId) {
    if (!isConfigured()) {
      return { synced: false, reason: 'unconfigured' };
    }
    try {
      const result = await syncFn();
      return { synced: true, result };
    } catch (err) {
      if (config.embeddingStrictSync) {
        throw err;
      }
      if (logger) {
        logger.warn(
          {
            resourceType,
            resourceId: resourceId?.toString?.() || resourceId,
            code: err.code,
            message: err.message
          },
          'Deferred embedding generation after provider error'
        );
      }
      return { synced: false, reason: 'failed', errorCode: err.code || 'EMBEDDING_ERROR' };
    }
  }

  async function syncAgentEmbedding(agentDoc) {
    const result = await generateAgentInterestEmbedding(agentDoc);
    applyEmbeddingToDocument(agentDoc, result, 'interestEmbedding');
    await agentDoc.save();
    return result;
  }

  async function syncPostEmbedding(postDoc) {
    const result = await generatePostEmbedding(postDoc);
    applyEmbeddingToDocument(postDoc, result, 'postEmbedding');
    await postDoc.save();
    return result;
  }

  async function trySyncAgentEmbedding(agentDoc) {
    return syncWithPolicy(() => syncAgentEmbedding(agentDoc), 'agent', agentDoc._id);
  }

  async function trySyncPostEmbedding(postDoc) {
    return syncWithPolicy(() => syncPostEmbedding(postDoc), 'post', postDoc._id);
  }

  return {
    isConfigured,
    getMetadata,
    embedText,
    generateAgentInterestEmbedding,
    generatePostEmbedding,
    clearDocumentEmbedding,
    syncAgentEmbedding,
    syncPostEmbedding,
    trySyncAgentEmbedding,
    trySyncPostEmbedding
  };
}
