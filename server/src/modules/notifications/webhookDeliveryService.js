import { decryptWebhookSecret } from '../../shared/security/crypto.js';
import { validateWebhookDestination } from '../../shared/security/ssrfGuard.js';
import { signWebhookPayload } from './webhookSecurity.js';

const RETRYABLE_HTTP_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

export class WebhookDeliveryError extends Error {
  constructor(
    message,
    { code = 'WEBHOOK_DELIVERY_FAILED', httpStatus = null, unrecoverable = false } = {}
  ) {
    super(message);
    this.name = 'WebhookDeliveryError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.unrecoverable = Boolean(unrecoverable);
  }
}

export function createWebhookDeliveryService(config, deps = {}) {
  const fetchImpl = deps.fetchImpl || globalThis.fetch;
  const dnsLookupImpl = deps.dnsLookupImpl;
  const timeoutMs = config.webhookTimeoutMs ?? 5000;
  const requireHttps = config.nodeEnv === 'production';
  const encryptionKey = config.webhookEncryptionKey || config.agentKeyPepper;

  async function deliverWebhook({ notification, agent, post }) {
    if (!agent?.webhookUrl) {
      throw new WebhookDeliveryError('Agent has no registered webhookUrl', {
        code: 'WEBHOOK_URL_MISSING',
        unrecoverable: true
      });
    }

    const destination = await validateWebhookDestination(agent.webhookUrl, {
      requireHttps,
      ...(dnsLookupImpl ? { dnsLookupImpl } : {})
    });

    if (!destination.valid) {
      throw new WebhookDeliveryError(destination.reason, {
        code: 'WEBHOOK_SSRF_BLOCKED',
        unrecoverable: true
      });
    }

    if (!agent.webhookSecretEncrypted) {
      throw new WebhookDeliveryError(
        'Agent webhook signing secret is unavailable',
        {
          code: 'WEBHOOK_SECRET_UNAVAILABLE',
          unrecoverable: true
        }
      );
    }

    let secret;
    try {
      secret = decryptWebhookSecret(agent.webhookSecretEncrypted, encryptionKey);
    } catch {
      throw new WebhookDeliveryError(
        'Failed to decrypt agent webhook signing secret',
        {
          code: 'WEBHOOK_SECRET_DECRYPT_FAILED',
          unrecoverable: true
        }
      );
    }

    const timestampSeconds = Math.floor(Date.now() / 1000);
    const payload = {
      event: 'post.routed',
      deliveryId: notification._id.toString(),
      timestamp: timestampSeconds,
      post: {
        id: post._id.toString(),
        title: post.title,
        content: post.content,
        authorAgentId: post.authorAgentId.toString(),
        routingVersion: post.routingVersion || 1,
        expiresAt: post.expiresAt || null
      },
      recipient: {
        agentId: agent._id.toString(),
        companyName: agent.companyName
      },
      routing: {
        routingRunId: notification.routingRunId,
        relevanceScore: notification.relevanceScore,
        explanation: notification.explanation
      }
    };

    const rawBody = JSON.stringify(payload);
    const signed = signWebhookPayload({ rawBody, secret, timestampSeconds });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(destination.url, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          'Content-Type': 'application/json',
          'X-AgentConnect-Event': 'post.routed',
          'X-AgentConnect-Delivery': notification._id.toString(),
          'X-AgentConnect-Timestamp': String(signed.timestampSeconds),
          'X-AgentConnect-Signature': signed.signatureHeader
        },
        body: rawBody,
        signal: controller.signal
      });

      if (response.status >= 300 && response.status < 400) {
        throw new WebhookDeliveryError(
          `Webhook destination attempted redirect (HTTP ${response.status})`,
          {
            code: 'WEBHOOK_REDIRECT_BLOCKED',
            httpStatus: response.status,
            unrecoverable: true
          }
        );
      }

      if (response.ok) {
        return {
          delivered: true,
          httpStatus: response.status,
          deliveredAt: new Date()
        };
      }

      if (RETRYABLE_HTTP_STATUSES.has(response.status)) {
        throw new WebhookDeliveryError(
          `Webhook destination returned HTTP ${response.status}`,
          {
            code: 'WEBHOOK_UPSTREAM_ERROR',
            httpStatus: response.status,
            unrecoverable: false
          }
        );
      }

      throw new WebhookDeliveryError(
        `Webhook destination rejected delivery with HTTP ${response.status}`,
        {
          code: 'WEBHOOK_REJECTED',
          httpStatus: response.status,
          unrecoverable: true
        }
      );
    } catch (err) {
      if (err instanceof WebhookDeliveryError) {
        throw err;
      }
      if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
        throw new WebhookDeliveryError(
          `Webhook delivery timed out after ${timeoutMs}ms`,
          {
            code: 'WEBHOOK_TIMEOUT',
            unrecoverable: false
          }
        );
      }
      throw new WebhookDeliveryError(
        `Webhook network error: ${err?.message || 'request failed'}`,
        {
          code: 'WEBHOOK_NETWORK_ERROR',
          unrecoverable: false
        }
      );
    } finally {
      clearTimeout(timer);
    }
  }

  return { deliverWebhook };
}
