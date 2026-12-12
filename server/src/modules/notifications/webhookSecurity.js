import crypto from 'node:crypto';
import { AppError } from '../../shared/errors.js';

export class WebhookSecurityError extends AppError {
  constructor(message, statusCode = 401, code = 'INVALID_WEBHOOK_SIGNATURE') {
    super(message, statusCode, code);
  }
}

/**
 * Sign a raw JSON webhook payload using HMAC-SHA256 and a Unix timestamp.
 */
export function signWebhookPayload({
  rawBody,
  secret,
  timestampSeconds = Math.floor(Date.now() / 1000)
}) {
  if (!secret || typeof secret !== 'string') {
    throw new WebhookSecurityError(
      'Webhook signing secret is required',
      500,
      'MISSING_WEBHOOK_SECRET'
    );
  }

  const bodyStr = typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody);
  const signedPayload = `${timestampSeconds}.${bodyStr}`;
  const signature = crypto
    .createHmac('sha256', secret)
    .update(signedPayload, 'utf8')
    .digest('hex');

  return {
    timestampSeconds,
    signature,
    signatureHeader: `t=${timestampSeconds},v1=${signature}`
  };
}

function parseSignatureHeader(signatureHeader) {
  if (typeof signatureHeader !== 'string' || !signatureHeader.trim()) {
    return null;
  }
  const parts = signatureHeader.split(',').map((p) => p.trim());
  let timestamp = null;
  const signatures = [];

  for (const part of parts) {
    const [k, v] = part.split('=');
    if (k === 't' && v && /^\d+$/.test(v)) {
      timestamp = Number(v);
    } else if (k === 'v1' && v && /^[a-f0-9]{64}$/i.test(v)) {
      signatures.push(v.toLowerCase());
    }
  }

  if (timestamp === null || signatures.length === 0) {
    return null;
  }
  return { timestamp, signatures };
}

/**
 * Create a replay guard backed by Redis (when provided) or a bounded in-memory map.
 */
export function createReplayGuard({ redisClient = null, defaultTtlSeconds = 300 } = {}) {
  const seen = new Map();

  function pruneExpired(nowMs) {
    for (const [key, expiresAt] of seen.entries()) {
      if (expiresAt <= nowMs) {
        seen.delete(key);
      }
    }
  }

  async function checkAndMark(replayKey, ttlSeconds = defaultTtlSeconds) {
    if (redisClient && typeof redisClient.set === 'function') {
      const result = await redisClient.set(
        `webhook:replay:${replayKey}`,
        '1',
        'EX',
        ttlSeconds,
        'NX'
      );
      return result === 'OK';
    }

    const nowMs = Date.now();
    if (seen.size > 5000) {
      pruneExpired(nowMs);
    }
    const existingExpiry = seen.get(replayKey);
    if (existingExpiry && existingExpiry > nowMs) {
      return false;
    }
    seen.set(replayKey, nowMs + ttlSeconds * 1000);
    return true;
  }

  return { checkAndMark };
}

/**
 * Verify HMAC-SHA256 webhook signature, timestamp tolerance, and replay uniqueness.
 */
export async function verifyWebhookSignature({
  rawBody,
  signatureHeader,
  timestampHeader = null,
  secret,
  nowSeconds = Math.floor(Date.now() / 1000),
  toleranceSeconds = 300,
  replayGuard = null
}) {
  const parsed = parseSignatureHeader(signatureHeader);
  if (!parsed) {
    throw new WebhookSecurityError(
      'Missing or malformed webhook signature header',
      401,
      'INVALID_WEBHOOK_SIGNATURE'
    );
  }

  if (timestampHeader !== null && timestampHeader !== undefined) {
    const headerTs = Number(timestampHeader);
    if (!Number.isFinite(headerTs) || headerTs !== parsed.timestamp) {
      throw new WebhookSecurityError(
        'Webhook timestamp header mismatch',
        401,
        'INVALID_WEBHOOK_SIGNATURE'
      );
    }
  }

  if (Math.abs(nowSeconds - parsed.timestamp) > toleranceSeconds) {
    throw new WebhookSecurityError(
      'Webhook timestamp outside allowed tolerance window',
      401,
      'WEBHOOK_TIMESTAMP_EXPIRED'
    );
  }

  const bodyStr = typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody);
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${parsed.timestamp}.${bodyStr}`, 'utf8')
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'hex');
  const matchedSignature = parsed.signatures.find((sig) => {
    const sigBuf = Buffer.from(sig, 'hex');
    return sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf);
  });

  if (!matchedSignature) {
    throw new WebhookSecurityError(
      'Webhook HMAC-SHA256 signature verification failed',
      401,
      'INVALID_WEBHOOK_SIGNATURE'
    );
  }

  if (replayGuard) {
    const replayKey = `${parsed.timestamp}:${matchedSignature}`;
    const isFresh = await replayGuard.checkAndMark(replayKey, toleranceSeconds);
    if (!isFresh) {
      throw new WebhookSecurityError(
        'Webhook delivery replay detected',
        409,
        'WEBHOOK_REPLAY_DETECTED'
      );
    }
  }

  return {
    valid: true,
    timestampSeconds: parsed.timestamp
  };
}
