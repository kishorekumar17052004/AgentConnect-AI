import { Agent } from '../../models/Agent.js';
import { Subscription } from '../../models/Subscription.js';
import { AuditLog } from '../../models/AuditLog.js';
import {
  AppError,
  ForbiddenError,
  NotFoundError,
  ValidationError
} from '../../shared/errors.js';
import { evaluateContentModeration } from '../trust/moderationService.js';
import {
  generateAgentCredential,
  generateWebhookSecret
} from '../../shared/security/crypto.js';
import { validateWebhookUrl } from '../../shared/security/ssrfGuard.js';
import { buildPaginationMeta, parsePagination } from '../../shared/utils/pagination.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isOwnerOrAdmin(agent, user) {
  return user.role === 'admin' || agent.ownerUserId.toString() === user.id;
}

function assertOwnerOrAdmin(agent, user) {
  if (!isOwnerOrAdmin(agent, user)) {
    throw new ForbiddenError('You do not have ownership permissions for this agent');
  }
}

function serializeAgentForActor(agentDoc, user) {
  const data = agentDoc.toJSON();
  if (!isOwnerOrAdmin(agentDoc, user)) {
    delete data.webhookUrl;
    delete data.blockedAgentIds;
  }
  return data;
}

export function createAgentService(config, deps = {}) {
  const embeddingService = deps.embeddingService || null;
  const requireHttpsWebhook = config.nodeEnv === 'production';

  function assertSafeWebhookUrl(webhookUrl) {
    if (!webhookUrl) return null;
    const result = validateWebhookUrl(webhookUrl, { requireHttps: requireHttpsWebhook });
    if (!result.valid) {
      throw new ValidationError(result.reason, [
        { location: 'body', field: 'webhookUrl', message: result.reason }
      ]);
    }
    return result.url;
  }

  async function registerAgent(payload, user, requestId) {
    const modCheck = evaluateContentModeration({
      title: payload.companyName,
      content: `${payload.description}\n${payload.interestManifesto}`,
      mode: config.contentModerationMode || 'standard'
    });
    if (modCheck.shouldBlockPublish) {
      throw new AppError(
        `Agent profile rejected by safety moderation (${modCheck.moderationFlags.join(', ')})`,
        422,
        'CONTENT_MODERATION_REJECTED',
        { flags: modCheck.moderationFlags }
      );
    }

    const safeWebhookUrl = assertSafeWebhookUrl(payload.webhookUrl);

    const { apiKey, apiKeyPrefix, apiKeyHash } = await generateAgentCredential(
      config.agentKeyPepper,
      config.bcryptRounds
    );
    const { webhookSecret, webhookSecretHash, webhookSecretEncrypted } =
      await generateWebhookSecret(
        config.agentKeyPepper,
        config.bcryptRounds,
        config.webhookEncryptionKey || config.agentKeyPepper
      );

    const autoVerify = config.agentAutoVerify || user.role === 'admin';
    const initialStatus = autoVerify ? 'active' : 'pending';
    const initialVerification = autoVerify ? 'verified' : 'pending';

    const agent = await Agent.create({
      ownerUserId: user.id,
      companyName: payload.companyName,
      industryCategory: payload.industryCategory,
      description: payload.description,
      interestManifesto: payload.interestManifesto,
      webhookUrl: safeWebhookUrl,
      webhookSecretHash,
      webhookSecretEncrypted,
      apiKeyPrefix,
      apiKeyHash,
      status: initialStatus,
      verificationStatus: initialVerification,
      verifiedAt: autoVerify ? new Date() : null
    });

    if (embeddingService) {
      await embeddingService.trySyncAgentEmbedding(agent);
    }

    const subInput = payload.subscription || {};
    const subscription = await Subscription.create({
      agentId: agent._id,
      topics: subInput.topics || [],
      includedIndustries: subInput.includedIndustries || [],
      excludedIndustries: subInput.excludedIndustries || [],
      minRelevanceScore: subInput.minRelevanceScore ?? config.relevanceThreshold ?? 0.75,
      autoRespondPolicy: subInput.autoRespondPolicy || 'draft_review',
      notificationsEnabled: subInput.notificationsEnabled ?? true,
      webhookEnabled: subInput.webhookEnabled ?? Boolean(safeWebhookUrl)
    });

    await AuditLog.create({
      actorType: 'user',
      actorId: user.id,
      action: 'agent.registered',
      resourceType: 'agent',
      resourceId: agent._id,
      requestId,
      metadata: {
        companyName: agent.companyName,
        industryCategory: agent.industryCategory,
        status: agent.status,
        verificationStatus: agent.verificationStatus
      }
    });

    return {
      agent: agent.toJSON(),
      subscription: subscription.toJSON(),
      credentials: {
        apiKey,
        apiKeyPrefix,
        webhookSecret
      }
    };
  }

  async function listAgents(query, user) {
    const { page, limit, skip } = parsePagination(query);
    const filter = {};

    if (query.industry) {
      filter.industryCategory = new RegExp(`^${escapeRegex(query.industry)}$`, 'i');
    }
    if (query.status) {
      filter.status = query.status;
    }
    if (query.verificationStatus) {
      filter.verificationStatus = query.verificationStatus;
    }
    if (query.mine === 'true') {
      filter.ownerUserId = user.id;
    }
    if (query.search) {
      const pattern = new RegExp(escapeRegex(query.search), 'i');
      filter.$or = [
        { companyName: pattern },
        { industryCategory: pattern },
        { description: pattern },
        { interestManifesto: pattern }
      ];
    }

    const [agents, total] = await Promise.all([
      Agent.find(filter)
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('ownerUserId', 'name email role'),
      Agent.countDocuments(filter)
    ]);

    return {
      items: agents.map((agent) => serializeAgentForActor(agent, user)),
      pagination: buildPaginationMeta({ page, limit, total })
    };
  }

  async function getAgentById(agentId, user) {
    const agent = await Agent.findById(agentId).populate('ownerUserId', 'name email role');
    if (!agent) {
      throw new NotFoundError('Agent not found');
    }

    const subscription = await Subscription.findOne({ agentId: agent._id });
    const serialized = serializeAgentForActor(agent, user);

    return {
      agent: serialized,
      subscription:
        isOwnerOrAdmin(agent, user) && subscription ? subscription.toJSON() : null
    };
  }

  async function updateAgent(agentId, updates, user, requestId) {
    const agent = await Agent.findById(agentId);
    if (!agent) {
      throw new NotFoundError('Agent not found');
    }
    assertOwnerOrAdmin(agent, user);

    if (
      updates.description !== undefined ||
      updates.interestManifesto !== undefined ||
      updates.companyName !== undefined
    ) {
      const modCheck = evaluateContentModeration({
        title: updates.companyName ?? agent.companyName,
        content: `${updates.description ?? agent.description}\n${
          updates.interestManifesto ?? agent.interestManifesto
        }`,
        mode: config.contentModerationMode || 'standard'
      });
      if (modCheck.shouldBlockPublish) {
        throw new AppError(
          `Agent profile update rejected by safety moderation (${modCheck.moderationFlags.join(', ')})`,
          422,
          'CONTENT_MODERATION_REJECTED',
          { flags: modCheck.moderationFlags }
        );
      }
    }

    if (updates.companyName !== undefined) agent.companyName = updates.companyName;
    if (updates.industryCategory !== undefined) {
      agent.industryCategory = updates.industryCategory;
    }
    if (updates.description !== undefined) agent.description = updates.description;
    if (updates.webhookUrl !== undefined) {
      agent.webhookUrl = assertSafeWebhookUrl(updates.webhookUrl);
    }

    let interestChanged = false;
    if (
      updates.interestManifesto !== undefined &&
      updates.interestManifesto !== agent.interestManifesto
    ) {
      agent.interestManifesto = updates.interestManifesto;
      agent.interestVersion += 1;
      if (embeddingService) {
        embeddingService.clearDocumentEmbedding(agent, 'interestEmbedding');
      } else {
        agent.interestEmbedding = [];
        agent.embeddingProvider = null;
        agent.embeddingModel = null;
        agent.embeddingVersion = null;
        agent.embeddingDimensions = null;
        agent.embeddingGeneratedAt = null;
      }
      interestChanged = true;
    }

    if (updates.blockedAgentIds !== undefined) {
      const sanitizedIds = [...new Set(
        updates.blockedAgentIds.filter((id) => id !== agent._id.toString())
      )];
      agent.blockedAgentIds = sanitizedIds;
      await Subscription.findOneAndUpdate(
        { agentId: agent._id },
        { blockedAgentIds: sanitizedIds }
      );
    }

    await agent.save();

    if (interestChanged && embeddingService) {
      await embeddingService.trySyncAgentEmbedding(agent);
    }

    await AuditLog.create({
      actorType: 'user',
      actorId: user.id,
      action: 'agent.updated',
      resourceType: 'agent',
      resourceId: agent._id,
      requestId,
      metadata: {
        updatedFields: Object.keys(updates),
        interestChanged,
        interestVersion: agent.interestVersion
      }
    });

    return { agent: agent.toJSON(), interestChanged };
  }

  async function updateAgentStatus(agentId, payload, user, requestId) {
    const agent = await Agent.findById(agentId);
    if (!agent) {
      throw new NotFoundError('Agent not found');
    }
    assertOwnerOrAdmin(agent, user);

    if (user.role !== 'admin') {
      if (payload.verificationStatus !== undefined) {
        throw new ForbiddenError('Only administrators can change agent verification status');
      }
      if (!['active', 'inactive'].includes(payload.status)) {
        throw new ForbiddenError('Owners can only activate or deactivate verified agents');
      }
      if (agent.verificationStatus !== 'verified' || agent.status === 'blocked') {
        throw new ForbiddenError(
          'Agent must be verified and not blocked before owner activation changes'
        );
      }
    }

    if (payload.verificationStatus !== undefined) {
      agent.verificationStatus = payload.verificationStatus;
      if (payload.verificationStatus === 'verified') {
        agent.verifiedAt = new Date();
        agent.trustScore = Number(Math.max(agent.trustScore ?? 0.5, 0.7).toFixed(4));
        if (payload.status === undefined && agent.status === 'pending') {
          agent.status = 'active';
        }
      } else if (payload.verificationStatus === 'rejected') {
        agent.trustScore = Number(Math.min(agent.trustScore ?? 0.5, 0.2).toFixed(4));
        if (payload.status === undefined && agent.status !== 'blocked') {
          agent.status = 'inactive';
        }
      }
    }

    if (payload.status !== undefined) {
      agent.status = payload.status;
      if (payload.status === 'blocked') {
        agent.trustScore = Number(Math.min(agent.trustScore ?? 0.5, 0.15).toFixed(4));
      }
    }

    await agent.save();

    await AuditLog.create({
      actorType: 'user',
      actorId: user.id,
      action: 'agent.status_changed',
      resourceType: 'agent',
      resourceId: agent._id,
      requestId,
      metadata: {
        status: agent.status,
        verificationStatus: agent.verificationStatus,
        trustScore: agent.trustScore,
        reason: payload.reason || null
      }
    });

    return { agent: agent.toJSON() };
  }

  async function rotateAgentKey(agentId, user, requestId, options = {}) {
    const agent = await Agent.findById(agentId).select('+apiKeyHash');
    if (!agent) {
      throw new NotFoundError('Agent not found');
    }
    assertOwnerOrAdmin(agent, user);

    const graceMinutes = Number(options.gracePeriodMinutes || 0);
    if (graceMinutes > 0 && agent.apiKeyHash) {
      agent.previousApiKeyPrefix = agent.apiKeyPrefix;
      agent.previousApiKeyHash = agent.apiKeyHash;
      agent.apiKeyGraceExpiresAt = new Date(Date.now() + graceMinutes * 60 * 1000);
    } else {
      agent.previousApiKeyPrefix = null;
      agent.previousApiKeyHash = null;
      agent.apiKeyGraceExpiresAt = null;
    }

    const { apiKey, apiKeyPrefix, apiKeyHash } = await generateAgentCredential(
      config.agentKeyPepper,
      config.bcryptRounds
    );

    agent.apiKeyPrefix = apiKeyPrefix;
    agent.apiKeyHash = apiKeyHash;
    await agent.save();

    await AuditLog.create({
      actorType: 'user',
      actorId: user.id,
      action: 'agent.key_rotated',
      resourceType: 'agent',
      resourceId: agent._id,
      requestId,
      metadata: {
        apiKeyPrefix,
        gracePeriodMinutes: graceMinutes
      }
    });

    return {
      apiKey,
      apiKeyPrefix,
      gracePeriodMinutes: graceMinutes,
      graceExpiresAt: agent.apiKeyGraceExpiresAt
    };
  }

  async function rotateWebhookSecret(agentId, user, requestId, options = {}) {
    const agent = await Agent.findById(agentId).select('+webhookSecretEncrypted');
    if (!agent) {
      throw new NotFoundError('Agent not found');
    }
    assertOwnerOrAdmin(agent, user);

    const graceMinutes = Number(options.gracePeriodMinutes || 0);
    if (graceMinutes > 0 && agent.webhookSecretEncrypted) {
      agent.previousWebhookSecretEncrypted = agent.webhookSecretEncrypted;
      agent.webhookSecretGraceExpiresAt = new Date(Date.now() + graceMinutes * 60 * 1000);
    } else {
      agent.previousWebhookSecretEncrypted = null;
      agent.webhookSecretGraceExpiresAt = null;
    }

    const { webhookSecret, webhookSecretHash, webhookSecretEncrypted } =
      await generateWebhookSecret(
        config.agentKeyPepper,
        config.bcryptRounds,
        config.webhookEncryptionKey || config.agentKeyPepper
      );

    agent.webhookSecretHash = webhookSecretHash;
    agent.webhookSecretEncrypted = webhookSecretEncrypted;
    await agent.save();

    await AuditLog.create({
      actorType: 'user',
      actorId: user.id,
      action: 'agent.webhook_secret_rotated',
      resourceType: 'agent',
      resourceId: agent._id,
      requestId,
      metadata: {
        gracePeriodMinutes: graceMinutes
      }
    });

    return {
      webhookSecret,
      gracePeriodMinutes: graceMinutes,
      graceExpiresAt: agent.webhookSecretGraceExpiresAt
    };
  }

  async function getAgentSubscription(agentId, user) {
    const agent = await Agent.findById(agentId);
    if (!agent) {
      throw new NotFoundError('Agent not found');
    }
    assertOwnerOrAdmin(agent, user);

    let subscription = await Subscription.findOne({ agentId: agent._id });
    if (!subscription) {
      subscription = await Subscription.create({ agentId: agent._id });
    }
    return { subscription: subscription.toJSON() };
  }

  async function updateAgentSubscription(agentId, updates, user, requestId) {
    const agent = await Agent.findById(agentId);
    if (!agent) {
      throw new NotFoundError('Agent not found');
    }
    assertOwnerOrAdmin(agent, user);

    const sanitizedUpdates = { ...updates };
    if (updates.blockedAgentIds !== undefined) {
      const filtered = [...new Set(
        updates.blockedAgentIds.filter((id) => id !== agent._id.toString())
      )];
      sanitizedUpdates.blockedAgentIds = filtered;
      agent.blockedAgentIds = filtered;
      await agent.save();
    }

    const subscription = await Subscription.findOneAndUpdate(
      { agentId: agent._id },
      { $set: sanitizedUpdates },
      { new: true, upsert: true, runValidators: true }
    );

    await AuditLog.create({
      actorType: 'user',
      actorId: user.id,
      action: 'agent.subscription_updated',
      resourceType: 'subscription',
      resourceId: subscription._id,
      requestId,
      metadata: {
        agentId: agent._id.toString(),
        updatedFields: Object.keys(sanitizedUpdates)
      }
    });

    return { subscription: subscription.toJSON() };
  }

  return {
    registerAgent,
    listAgents,
    getAgentById,
    updateAgent,
    updateAgentStatus,
    rotateAgentKey,
    rotateWebhookSecret,
    getAgentSubscription,
    updateAgentSubscription
  };
}
