import { z } from 'zod';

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
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60000),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(100),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(20),
  POST_MAX_LENGTH: z.coerce.number().int().min(100).max(20000).default(5000),
  DEFAULT_POST_EXPIRY_HOURS: z.coerce.number().int().min(1).max(8760).default(168)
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
    rateLimitWindowMs: parsed.data.RATE_LIMIT_WINDOW_MS,
    rateLimitMax: parsed.data.RATE_LIMIT_MAX,
    authRateLimitMax: parsed.data.AUTH_RATE_LIMIT_MAX,
    postMaxLength: parsed.data.POST_MAX_LENGTH,
    defaultPostExpiryHours: parsed.data.DEFAULT_POST_EXPIRY_HOURS
  });
}
