import crypto from 'node:crypto';
import bcrypt from 'bcrypt';

export async function hashPassword(password, rounds) {
  return bcrypt.hash(password, rounds);
}

export async function verifyPassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash);
}

/**
 * Derive a keyed digest before bcrypt hashing so long API secrets are handled uniformly.
 */
function pepperSecret(secret, pepper) {
  return crypto.createHmac('sha256', pepper).update(secret).digest('hex');
}

/**
 * Generate a one-time agent API key (`agk_<prefix>_<random>`) and its bcrypt hash.
 */
export async function generateAgentCredential(pepper, rounds) {
  const prefixBody = crypto.randomBytes(4).toString('hex');
  const apiKeyPrefix = `agk_${prefixBody}`;
  const rawSecret = crypto.randomBytes(24).toString('hex');
  const apiKey = `${apiKeyPrefix}_${rawSecret}`;
  const apiKeyHash = await bcrypt.hash(pepperSecret(apiKey, pepper), rounds);

  return { apiKey, apiKeyPrefix, apiKeyHash };
}

export async function verifyAgentCredential(apiKey, apiKeyHash, pepper) {
  return bcrypt.compare(pepperSecret(apiKey, pepper), apiKeyHash);
}

export function extractAgentKeyPrefix(apiKey) {
  if (typeof apiKey !== 'string') return null;
  const match = apiKey.match(/^(agk_[a-f0-9]{8})_[a-f0-9]{48}$/);
  return match ? match[1] : null;
}

function deriveAesKey(secretKey) {
  return crypto.createHash('sha256').update(String(secretKey)).digest();
}

/**
 * Encrypt a webhook signing secret using AES-256-GCM so workers can compute
 * HMAC-SHA256 signatures without storing plaintext secrets at rest.
 */
export function encryptWebhookSecret(plaintext, secretKey) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveAesKey(secretKey), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptWebhookSecret(ciphertext, secretKey) {
  if (typeof ciphertext !== 'string') {
    throw new Error('Missing encrypted webhook secret');
  }
  const parts = ciphertext.split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted webhook secret');
  }
  const [ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    deriveAesKey(secretKey),
    Buffer.from(ivHex, 'hex')
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final()
  ]);
  return decrypted.toString('utf8');
}

/**
 * Generate a one-time webhook signing secret (`whsec_<random>`), its bcrypt hash,
 * and an AES-256-GCM encrypted envelope for outbound HMAC-SHA256 signing.
 */
export async function generateWebhookSecret(pepper, rounds, encryptionKey = pepper) {
  const webhookSecret = `whsec_${crypto.randomBytes(24).toString('hex')}`;
  const webhookSecretHash = await bcrypt.hash(
    pepperSecret(webhookSecret, pepper),
    rounds
  );
  const webhookSecretEncrypted = encryptWebhookSecret(webhookSecret, encryptionKey);
  return { webhookSecret, webhookSecretHash, webhookSecretEncrypted };
}
