import { z } from 'zod';

export const EMBEDDING_PROVIDERS = Object.freeze([
  'openai',
  'gemini',
  'voyage',
  'openai_compatible'
]);

export const RERANKER_PROVIDERS = Object.freeze([
  'local_reranker',
  'openai',
  'gemini',
  'cohere',
  'openai_compatible'
]);

export const LLM_PROVIDERS = Object.freeze([
  'openai',
  'gemini',
  'anthropic',
  'openai_compatible'
]);

const DEFAULT_LLM_MODELS = Object.freeze({
  openai: 'gpt-4o-mini',
  gemini: 'gemini-3.1-flash-lite',
  anthropic: 'claude-3-5-haiku-latest',
  openai_compatible: 'gpt-4o-mini'
});

const DEFAULT_EMBEDDING_MODELS = Object.freeze({
  openai: 'text-embedding-3-small',
  gemini: 'gemini-embedding-001',
  voyage: 'voyage-3',
  openai_compatible: 'text-embedding-3-small'
});

const DEFAULT_RERANKER_MODELS = Object.freeze({
  local_reranker: 'local-cross-scorer-v1',
  openai: 'gpt-4o-mini',
  gemini: 'gemini-3.1-flash-lite',
  cohere: 'rerank-v3.5',
  openai_compatible: 'gpt-4o-mini'
});

const booleanFromEnv = z
  .union([z.boolean(), z.string()])
  .optional()
  .default(false)
  .transform((val) => {
    if (typeof val === 'boolean') return val;
    return val.trim().toLowerCase() === 'true';
  });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGODB_URI: z
    .string()
    .trim()
    .min(1, 'MONGODB_URI is required')
    .refine(
      (val) => val.startsWith('mongodb://') || val.startsWith('mongodb+srv://'),
      'MONGODB_URI must start with mongodb:// or mongodb+srv://'
    ),
  CORS_ORIGIN: z.string().trim().min(1).default('http://localhost:5173'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  JSON_BODY_LIMIT: z.string().trim().min(1).default('100kb'),
  JWT_SECRET: z
    .string()
    .trim()
    .min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().trim().min(1).default('1d'),
  AGENT_KEY_PEPPER: z
    .string()
    .trim()
    .min(16, 'AGENT_KEY_PEPPER must be at least 16 characters'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(14).default(10),
  AGENT_AUTO_VERIFY: booleanFromEnv,
  ADMIN_BOOTSTRAP_NAME: z.string().trim().min(2).max(100).default('Platform Administrator'),
  ADMIN_BOOTSTRAP_EMAIL: z
    .string()
    .trim()
    .toLowerCase()
    .optional()
    .default('')
    .refine(
      (val) => val === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
      'ADMIN_BOOTSTRAP_EMAIL must be a valid email address when set'
    ),
  ADMIN_BOOTSTRAP_PASSWORD: z
    .string()
    .optional()
    .default('')
    .refine(
      (val) => val === '' || val.length >= 8,
      'ADMIN_BOOTSTRAP_PASSWORD must be at least 8 characters when set'
    ),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60000),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(100),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(20),
  AI_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(30),
  WRITE_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(60),
  WEBHOOK_TEST_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(15),
  POST_MAX_LENGTH: z.coerce.number().int().min(100).max(20000).default(5000),
  DEFAULT_POST_EXPIRY_HOURS: z.coerce.number().int().min(1).max(8760).default(168),
  MIN_AGENT_TRUST_SCORE: z.coerce.number().min(0).max(1).default(0.2),
  CONTENT_MODERATION_MODE: z.enum(['permissive', 'standard', 'strict']).default('standard'),
  STRICT_PROMPT_INJECTION_BLOCK: z
    .union([z.boolean(), z.string()])
    .optional()
    .default(true)
    .transform((val) => {
      if (typeof val === 'boolean') return val;
      return val.trim().toLowerCase() !== 'false';
    }),
  EMBEDDING_PROVIDER: z.enum(EMBEDDING_PROVIDERS).default('openai'),
  EMBEDDING_API_KEY: z.string().trim().optional().default(''),
  EMBEDDING_MODEL: z.string().trim().optional().default(''),
  EMBEDDING_VERSION: z.string().trim().min(1).default('v1'),
  EMBEDDING_DIMENSIONS: z.coerce.number().int().min(1).max(8192).default(1536),
  EMBEDDING_BASE_URL: z
    .string()
    .trim()
    .optional()
    .default('')
    .refine(
      (val) => val === '' || val.startsWith('http://') || val.startsWith('https://'),
      'EMBEDDING_BASE_URL must start with http:// or https://'
    ),
  EMBEDDING_TIMEOUT_MS: z.coerce.number().int().min(100).max(120000).default(15000),
  EMBEDDING_MAX_RETRIES: z.coerce.number().int().min(0).max(10).default(3),
  EMBEDDING_RETRY_BASE_DELAY_MS: z.coerce.number().int().min(10).max(30000).default(250),
  EMBEDDING_STRICT_SYNC: booleanFromEnv,
  VECTOR_SEARCH_INDEX_NAME: z
    .string()
    .trim()
    .min(1)
    .default('agent_interest_vector_index'),
  VECTOR_TOP_K: z.coerce.number().int().min(1).max(100).optional(),
  VECTOR_SEARCH_TOP_K: z.coerce.number().int().min(1).max(100).optional(),
  VECTOR_SEARCH_NUM_CANDIDATES: z.coerce.number().int().min(1).max(10000).default(200),
  VECTOR_SEARCH_LOCAL_FALLBACK: booleanFromEnv,
  RELEVANCE_THRESHOLD: z.coerce.number().min(0).max(1).default(0.75),
  MAX_RECIPIENTS_PER_POST: z.coerce.number().int().min(1).max(100).default(5),
  RERANKER_PROVIDER: z.enum(RERANKER_PROVIDERS).default('local_reranker'),
  RERANKER_API_KEY: z.string().trim().optional().default(''),
  RERANKER_MODEL: z.string().trim().optional().default(''),
  RERANKER_BASE_URL: z
    .string()
    .trim()
    .optional()
    .default('')
    .refine(
      (val) => val === '' || val.startsWith('http://') || val.startsWith('https://'),
      'RERANKER_BASE_URL must start with http:// or https://'
    ),
  RERANKER_TIMEOUT_MS: z.coerce.number().int().min(100).max(120000).default(15000),
  RERANKER_MAX_RETRIES: z.coerce.number().int().min(0).max(10).default(2),
  RERANKER_RETRY_BASE_DELAY_MS: z.coerce.number().int().min(10).max(30000).default(250),
  RERANKER_RETRIEVAL_WEIGHT: z.coerce.number().min(0).max(1).default(0.65),
  REDIS_URL: z
    .string()
    .trim()
    .optional()
    .default('')
    .refine(
      (val) => val === '' || val.startsWith('redis://') || val.startsWith('rediss://'),
      'REDIS_URL must start with redis:// or rediss://'
    ),
  USE_REDIS_QUEUE: z.union([z.boolean(), z.string()]).optional(),
  QUEUE_DEV_FALLBACK: booleanFromEnv,
  RUN_EMBEDDED_WORKER: booleanFromEnv,
  ROUTING_QUEUE_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(3),
  ROUTING_QUEUE_MAX_RETRIES: z.coerce.number().int().min(0).max(10).default(2),
  ROUTING_QUEUE_RETRY_BASE_DELAY_MS: z.coerce.number().int().min(10).max(60000).default(500),
  NOTIFICATION_QUEUE_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),
  WEBHOOK_TIMEOUT_MS: z.coerce.number().int().min(100).max(60000).default(5000),
  WEBHOOK_MAX_RETRIES: z.coerce.number().int().min(0).max(10).default(3),
  WEBHOOK_RETRY_BASE_DELAY_MS: z.coerce.number().int().min(10).max(60000).default(500),
  WEBHOOK_SIGNATURE_TOLERANCE_SEC: z.coerce.number().int().min(30).max(3600).default(300),
  WEBHOOK_SECRET_ENCRYPTION_KEY: z
    .string()
    .trim()
    .optional()
    .default('')
    .refine(
      (val) => val === '' || val.length >= 16,
      'WEBHOOK_SECRET_ENCRYPTION_KEY must be at least 16 characters when set'
    ),
  LLM_PROVIDER: z.enum(LLM_PROVIDERS).default('openai'),
  LLM_API_KEY: z.string().trim().optional().default(''),
  LLM_MODEL: z.string().trim().optional().default(''),
  LLM_BASE_URL: z
    .string()
    .trim()
    .optional()
    .default('')
    .refine(
      (val) => val === '' || val.startsWith('http://') || val.startsWith('https://'),
      'LLM_BASE_URL must start with http:// or https://'
    ),
  LLM_TIMEOUT_MS: z.coerce.number().int().min(100).max(120000).default(15000),
  LLM_MAX_RETRIES: z.coerce.number().int().min(0).max(10).default(2),
  LLM_RETRY_BASE_DELAY_MS: z.coerce.number().int().min(10).max(30000).default(250)
});

/**
 * Validate and normalize server environment variables.
 * Never logs or exposes secret values on failure.
 * @param {NodeJS.ProcessEnv} [envSource=process.env]
 */
export function loadConfig(envSource = process.env) {
  const parsed = envSchema.safeParse(envSource);

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  const corsOrigins = parsed.data.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  const embeddingProvider = parsed.data.EMBEDDING_PROVIDER;
  const embeddingModel =
    parsed.data.EMBEDDING_MODEL || DEFAULT_EMBEDDING_MODELS[embeddingProvider];
  const rerankerProvider = parsed.data.RERANKER_PROVIDER;
  const rerankerModel =
    parsed.data.RERANKER_MODEL || DEFAULT_RERANKER_MODELS[rerankerProvider];
  const resolvedTopK =
    parsed.data.VECTOR_TOP_K ?? parsed.data.VECTOR_SEARCH_TOP_K ?? 50;
  const resolvedSearchTopK =
    parsed.data.VECTOR_SEARCH_TOP_K ?? parsed.data.VECTOR_TOP_K ?? 50;
  const redisUrl = parsed.data.REDIS_URL;
  const useRedisQueue =
    parsed.data.USE_REDIS_QUEUE !== undefined
      ? typeof parsed.data.USE_REDIS_QUEUE === 'boolean'
        ? parsed.data.USE_REDIS_QUEUE
        : parsed.data.USE_REDIS_QUEUE.trim().toLowerCase() === 'true'
      : Boolean(redisUrl);

  if (parsed.data.NODE_ENV === 'production' && (!useRedisQueue || !redisUrl)) {
    throw new Error(
      'Invalid environment configuration: REDIS_URL and USE_REDIS_QUEUE=true are required in production (in-memory queue fallback is forbidden in production)'
    );
  }
  const webhookEncryptionKey =
    parsed.data.WEBHOOK_SECRET_ENCRYPTION_KEY || parsed.data.AGENT_KEY_PEPPER;
  const llmProvider = parsed.data.LLM_PROVIDER;
  const llmModel = parsed.data.LLM_MODEL || DEFAULT_LLM_MODELS[llmProvider];

  return Object.freeze({
    nodeEnv: parsed.data.NODE_ENV,
    port: parsed.data.PORT,
    mongodbUri: parsed.data.MONGODB_URI,
    corsOrigins,
    logLevel: parsed.data.LOG_LEVEL,
    jsonBodyLimit: parsed.data.JSON_BODY_LIMIT,
    jwtSecret: parsed.data.JWT_SECRET,
    jwtExpiresIn: parsed.data.JWT_EXPIRES_IN,
    agentKeyPepper: parsed.data.AGENT_KEY_PEPPER,
    bcryptRounds: parsed.data.BCRYPT_ROUNDS,
    agentAutoVerify: parsed.data.AGENT_AUTO_VERIFY,
    adminBootstrapName: parsed.data.ADMIN_BOOTSTRAP_NAME,
    adminBootstrapEmail: parsed.data.ADMIN_BOOTSTRAP_EMAIL,
    adminBootstrapPassword: parsed.data.ADMIN_BOOTSTRAP_PASSWORD,
    rateLimitWindowMs: parsed.data.RATE_LIMIT_WINDOW_MS,
    rateLimitMax: parsed.data.RATE_LIMIT_MAX,
    authRateLimitMax: parsed.data.AUTH_RATE_LIMIT_MAX,
    aiRateLimitMax: parsed.data.AI_RATE_LIMIT_MAX,
    writeRateLimitMax: parsed.data.WRITE_RATE_LIMIT_MAX,
    webhookTestRateLimitMax: parsed.data.WEBHOOK_TEST_RATE_LIMIT_MAX,
    postMaxLength: parsed.data.POST_MAX_LENGTH,
    defaultPostExpiryHours: parsed.data.DEFAULT_POST_EXPIRY_HOURS,
    minAgentTrustScore: parsed.data.MIN_AGENT_TRUST_SCORE,
    contentModerationMode: parsed.data.CONTENT_MODERATION_MODE,
    strictPromptInjectionBlock: parsed.data.STRICT_PROMPT_INJECTION_BLOCK,
    embeddingProvider,
    embeddingApiKey: parsed.data.EMBEDDING_API_KEY,
    embeddingModel,
    embeddingVersion: parsed.data.EMBEDDING_VERSION,
    embeddingDimensions: parsed.data.EMBEDDING_DIMENSIONS,
    embeddingBaseUrl: parsed.data.EMBEDDING_BASE_URL,
    embeddingTimeoutMs: parsed.data.EMBEDDING_TIMEOUT_MS,
    embeddingMaxRetries: parsed.data.EMBEDDING_MAX_RETRIES,
    embeddingRetryBaseDelayMs: parsed.data.EMBEDDING_RETRY_BASE_DELAY_MS,
    embeddingStrictSync: parsed.data.EMBEDDING_STRICT_SYNC,
    vectorSearchIndexName: parsed.data.VECTOR_SEARCH_INDEX_NAME,
    vectorTopK: resolvedTopK,
    vectorSearchTopK: resolvedSearchTopK,
    vectorSearchNumCandidates: parsed.data.VECTOR_SEARCH_NUM_CANDIDATES,
    vectorSearchLocalFallback: parsed.data.VECTOR_SEARCH_LOCAL_FALLBACK,
    relevanceThreshold: parsed.data.RELEVANCE_THRESHOLD,
    maxRecipientsPerPost: parsed.data.MAX_RECIPIENTS_PER_POST,
    rerankerProvider,
    rerankerApiKey: parsed.data.RERANKER_API_KEY,
    rerankerModel,
    rerankerBaseUrl: parsed.data.RERANKER_BASE_URL,
    rerankerTimeoutMs: parsed.data.RERANKER_TIMEOUT_MS,
    rerankerMaxRetries: parsed.data.RERANKER_MAX_RETRIES,
    rerankerRetryBaseDelayMs: parsed.data.RERANKER_RETRY_BASE_DELAY_MS,
    rerankerRetrievalWeight: parsed.data.RERANKER_RETRIEVAL_WEIGHT,
    redisUrl,
    useRedisQueue,
    queueDevFallback: parsed.data.QUEUE_DEV_FALLBACK,
    runEmbeddedWorker: parsed.data.RUN_EMBEDDED_WORKER,
    routingQueueConcurrency: parsed.data.ROUTING_QUEUE_CONCURRENCY,
    routingQueueMaxRetries: parsed.data.ROUTING_QUEUE_MAX_RETRIES,
    routingQueueRetryBaseDelayMs: parsed.data.ROUTING_QUEUE_RETRY_BASE_DELAY_MS,
    notificationQueueConcurrency: parsed.data.NOTIFICATION_QUEUE_CONCURRENCY,
    webhookTimeoutMs: parsed.data.WEBHOOK_TIMEOUT_MS,
    webhookMaxRetries: parsed.data.WEBHOOK_MAX_RETRIES,
    webhookRetryBaseDelayMs: parsed.data.WEBHOOK_RETRY_BASE_DELAY_MS,
    webhookSignatureToleranceSec: parsed.data.WEBHOOK_SIGNATURE_TOLERANCE_SEC,
    webhookEncryptionKey,
    llmProvider,
    llmApiKey: parsed.data.LLM_API_KEY,
    llmModel,
    llmBaseUrl: parsed.data.LLM_BASE_URL,
    llmTimeoutMs: parsed.data.LLM_TIMEOUT_MS,
    llmMaxRetries: parsed.data.LLM_MAX_RETRIES,
    llmRetryBaseDelayMs: parsed.data.LLM_RETRY_BASE_DELAY_MS
  });
}
