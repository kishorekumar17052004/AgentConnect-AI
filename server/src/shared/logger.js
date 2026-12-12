import pino from 'pino';

/**
 * Create a structured JSON logger with automatic redaction of credentials and secrets.
 * @param {{ level?: string, nodeEnv?: string }} [options]
 */
export function createLogger({ level = 'info', nodeEnv = 'development' } = {}) {
  return pino({
    level: nodeEnv === 'test' && level === 'info' ? 'silent' : level,
    base: {
      service: 'agentconnect-api',
      env: nodeEnv
    },
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers["x-agent-key"]',
        'req.headers.cookie',
        '*.password',
        '*.passwordHash',
        '*.apiKey',
        '*.embeddingApiKey',
        '*.rerankerApiKey',
        '*.llmApiKey',
        '*.webhookSecretEncrypted',
        '*.webhookEncryptionKey',
        '*.secret',
        '*.token',
        '*.mongodbUri'
      ],
      censor: '[REDACTED]'
    }
  });
}
