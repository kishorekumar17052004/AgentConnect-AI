import { PlatformSettings } from '../../models/PlatformSettings.js';
import { AuditLog } from '../../models/AuditLog.js';

export function createSettingsService(config) {
  async function getRuntimeDoc() {
    return PlatformSettings.findOne({ key: 'default' }).lean();
  }

  function getProviderStatus() {
    return {
      embedding: {
        provider: config.embeddingProvider,
        model: config.embeddingModel,
        version: config.embeddingVersion,
        dimensions: config.embeddingDimensions,
        configured:
          config.embeddingProvider === 'openai_compatible'
            ? Boolean(config.embeddingBaseUrl)
            : Boolean(config.embeddingApiKey)
      },
      reranker: {
        provider: config.rerankerProvider,
        model: config.rerankerModel,
        retrievalWeight: config.rerankerRetrievalWeight,
        configured:
          config.rerankerProvider === 'local_reranker' ||
          config.rerankerProvider === 'openai_compatible'
            ? true
            : Boolean(config.rerankerApiKey)
      },
      llm: {
        provider: config.llmProvider,
        model: config.llmModel,
        configured:
          config.llmProvider === 'openai_compatible'
            ? Boolean(config.llmBaseUrl)
            : Boolean(config.llmApiKey)
      },
      queue: {
        backend: config.useRedisQueue && config.redisUrl ? 'bullmq_redis' : 'in_memory',
        redisConfigured: Boolean(config.redisUrl),
        concurrency: config.routingQueueConcurrency ?? 3,
        maxRetries: config.routingQueueMaxRetries ?? 2,
        retryBaseDelayMs: config.routingQueueRetryBaseDelayMs ?? 500,
        notificationConcurrency: config.notificationQueueConcurrency ?? 5
      }
    };
  }

  async function getEffectiveSettings() {
    const doc = await getRuntimeDoc();

    const routing = {
      relevanceThreshold: doc?.relevanceThreshold ?? config.relevanceThreshold ?? 0.75,
      vectorTopK: doc?.vectorTopK ?? config.vectorTopK ?? 50,
      maxRecipientsPerPost: doc?.maxRecipientsPerPost ?? config.maxRecipientsPerPost ?? 5
    };

    const trustAndSafety = {
      minAgentTrustScore: doc?.minAgentTrustScore ?? config.minAgentTrustScore ?? 0.2,
      contentModerationMode: doc?.contentModerationMode || config.contentModerationMode || 'standard',
      strictPromptInjectionBlock:
        doc?.strictPromptInjectionBlock ?? config.strictPromptInjectionBlock ?? true,
      agentAutoVerify: Boolean(config.agentAutoVerify),
      webhookSignatureToleranceSec: config.webhookSignatureToleranceSec ?? 300,
      rateLimitWindowMs: config.rateLimitWindowMs,
      rateLimitMax: config.rateLimitMax,
      authRateLimitMax: config.authRateLimitMax,
      aiRateLimitMax: config.aiRateLimitMax,
      writeRateLimitMax: config.writeRateLimitMax
    };

    return {
      routing,
      trustAndSafety,
      providers: getProviderStatus(),
      updatedAt: doc?.updatedAt || null
    };
  }

  async function updateRuntimeSettings(updates, adminUser, requestId) {
    const allowed = {};
    if (updates.relevanceThreshold !== undefined) {
      allowed.relevanceThreshold = updates.relevanceThreshold;
    }
    if (updates.vectorTopK !== undefined) {
      allowed.vectorTopK = updates.vectorTopK;
    }
    if (updates.maxRecipientsPerPost !== undefined) {
      allowed.maxRecipientsPerPost = updates.maxRecipientsPerPost;
    }
    if (updates.minAgentTrustScore !== undefined) {
      allowed.minAgentTrustScore = updates.minAgentTrustScore;
    }
    if (updates.contentModerationMode !== undefined) {
      allowed.contentModerationMode = updates.contentModerationMode;
    }
    if (updates.strictPromptInjectionBlock !== undefined) {
      allowed.strictPromptInjectionBlock = updates.strictPromptInjectionBlock;
    }

    const updated = await PlatformSettings.findOneAndUpdate(
      { key: 'default' },
      {
        $set: {
          ...allowed,
          updatedByUserId: adminUser.id
        }
      },
      { new: true, upsert: true, runValidators: true }
    );

    await AuditLog.create({
      actorType: 'user',
      actorId: adminUser.id,
      action: 'settings.updated',
      resourceType: 'platform_settings',
      resourceId: updated._id,
      requestId,
      metadata: { updatedFields: Object.keys(allowed) }
    });

    return getEffectiveSettings();
  }

  return {
    getEffectiveSettings,
    updateRuntimeSettings
  };
}
