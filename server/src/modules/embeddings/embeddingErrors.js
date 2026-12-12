import { AppError } from '../../shared/errors.js';

export class EmbeddingConfigError extends AppError {
  constructor(
    message = 'Embedding provider is not configured',
    code = 'EMBEDDING_PROVIDER_UNCONFIGURED',
    details = null
  ) {
    super(message, 503, code, details);
    this.retryable = false;
  }
}

export class EmbeddingProviderError extends AppError {
  constructor(
    message = 'Embedding provider request failed',
    {
      statusCode = 502,
      code = 'EMBEDDING_PROVIDER_ERROR',
      retryable = false,
      provider = null,
      upstreamStatus = null,
      retryAfterMs = null,
      details = null
    } = {}
  ) {
    super(message, statusCode, code, details);
    this.retryable = Boolean(retryable);
    this.provider = provider;
    this.upstreamStatus = upstreamStatus;
    this.retryAfterMs = retryAfterMs;
  }
}

export class EmbeddingValidationError extends AppError {
  constructor(
    message = 'Invalid embedding vector',
    code = 'EMBEDDING_INVALID_VECTOR',
    details = null
  ) {
    super(message, 502, code, details);
    this.retryable = false;
  }
}

export class IncompatibleEmbeddingError extends AppError {
  constructor(
    message = 'Cannot compare embeddings from incompatible models or dimensions',
    details = null
  ) {
    super(message, 409, 'INCOMPATIBLE_EMBEDDING_MODEL', details);
    this.retryable = false;
  }
}

export class VectorIndexUnavailableError extends AppError {
  constructor(
    message = 'MongoDB Atlas Vector Search index is unavailable',
    details = null
  ) {
    super(message, 503, 'VECTOR_INDEX_UNAVAILABLE', details);
    this.retryable = false;
  }
}
