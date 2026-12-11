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

/**
 * Generate a one-time webhook signing secret (`whsec_<random>`) and its hash.
 */
export async function generateWebhookSecret(pepper, rounds) {
  const webhookSecret = `whsec_${crypto.randomBytes(24).toString('hex')}`;
  const webhookSecretHash = await bcrypt.hash(
    pepperSecret(webhookSecret, pepper),
    rounds
  );
  return { webhookSecret, webhookSecretHash };
}
