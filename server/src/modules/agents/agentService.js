import mongoose from 'mongoose';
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
    delete data.verificationHistory;
    delete data.rejectionReason;
    delete data.suspensionReason;
  }
  return data;
}

function appendVerificationHistory(
  agent,
  {
    action,
    previousStatus,
    newStatus,
    previousVerificationStatus,
    newVerificationStatus,
    actorUser,
    reason = null
  }
) {
  if (!Array.isArray(agent.verificationHistory)) {
    agent.verificationHistory = [];
  }
  agent.verificationHistory.push({
    agentId: agent._id,
    action,
    previousStatus,
    newStatus,
    previousVerificationStatus,
    newVerificationStatus,
    adminId: actorUser.id,
    adminEmail: actorUser.email || null,
    reason: reason || null,
    timestamp: new Date()
  });
}

export function createAgentService(config, deps = {}) {
  const embeddingService = deps.embeddingService || null;
  const settingsService = deps.settingsService || null;
  const requireHttpsWebhook = config.nodeEnv === 'production';

  async function moderateAgentProfile(title, content) {
    const effective = settingsService ? await settingsService.getEffectiveSettings() : null;
    const mode =
      effective?.trustAndSafety?.contentModerationMode ||
      config.contentModerationMode ||
      'standard';
    const strictPromptInjectionBlock =
      effective?.trustAndSafety?.strictPromptInjectionBlock ??
      config.strictPromptInjectionBlock ??
      true;
    return evaluateContentModeration({
      title,
      content,
      mode,
      strictPromptInjectionBlock
    });
  }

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
    const modCheck = await moderateAgentProfile(
      payload.companyName,
      `${payload.description}\n${payload.interestManifesto}`
    );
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
    const agentObjectId = new mongoose.Types.ObjectId();

    const agent = await Agent.create({
      _id: agentObjectId,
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
      verifiedAt: autoVerify ? new Date() : null,
      verifiedByUserId: autoVerify ? user.id : null,
      verificationHistory: autoVerify
        ? [
            {
              agentId: agentObjectId,
              action: 'approved',
              previousStatus: 'pending',
              newStatus: initialStatus,
              previousVerificationStatus: 'pending',
              newVerificationStatus: initialVerification,
              adminId: user.id,
              adminEmail: user.email || null,
              reason: user.role === 'admin' ? 'Registered by administrator' : 'Auto-verified by policy',
              timestamp: new Date()
            }
          ]
        : []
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
      const modCheck = await moderateAgentProfile(
        updates.companyName ?? agent.companyName,
        `${updates.description ?? agent.description}\n${
          updates.interestManifesto ?? agent.interestManifesto
        }`
      );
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

  async function listPendingAgents(query = {}) {
    const { page, limit, skip } = parsePagination(query);
    const filter = {};
    if (query.verificationStatus) {
      filter.verificationStatus = query.verificationStatus;
    } else if (!query.status) {
      filter.verificationStatus = 'pending';
    }
    if (query.status) {
      filter.status = query.status;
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
        .sort({ createdAt: 1 })
        .skip(skip)
        .limit(limit)
        .populate('ownerUserId', 'name email role'),
      Agent.countDocuments(filter)
    ]);

    return {
      items: agents.map((agent) => agent.toJSON()),
      pagination: buildPaginationMeta({ page, limit, total })
    };
  }

  async function approveAgent(agentId, payload = {}, adminUser, requestId) {
    if (adminUser?.role !== 'admin') {
      throw new ForbiddenError('Only administrators can approve agents');
    }
    const agent = await Agent.findById(agentId);
    if (!agent) {
      throw new NotFoundError('Agent not found');
    }
    if (agent.status === 'blocked') {
      throw new ValidationError('Blocked agents cannot be approved via the verification workflow');
    }
    if (agent.verificationStatus === 'verified' && agent.status === 'active') {
      throw new ValidationError('Agent is already verified and active');
    }
    if (!['pending', 'rejected'].includes(agent.verificationStatus)) {
      throw new ValidationError(
        `Cannot approve agent from verification status '${agent.verificationStatus}'`
      );
    }

    const previousStatus = agent.status;
    const previousVerificationStatus = agent.verificationStatus;
    const reason = payload.reason || 'Approved after administrator verification review';

    agent.verificationStatus = 'verified';
    agent.status = 'active';
    agent.verifiedAt = new Date();
    agent.verifiedByUserId = adminUser.id;
    agent.rejectedAt = null;
    agent.rejectionReason = null;
    agent.suspendedAt = null;
    agent.suspensionReason = null;
    agent.trustScore = Number(Math.max(agent.trustScore ?? 0.5, 0.7).toFixed(4));

    appendVerificationHistory(agent, {
      action: 'approved',
      previousStatus,
      newStatus: agent.status,
      previousVerificationStatus,
      newVerificationStatus: agent.verificationStatus,
      actorUser: adminUser,
      reason
    });

    await agent.save();

    await AuditLog.create({
      actorType: 'user',
      actorId: adminUser.id,
      action: 'agent.approved',
      resourceType: 'agent',
      resourceId: agent._id,
      requestId,
      metadata: {
        agentId: agent._id.toString(),
        previousStatus,
        newStatus: agent.status,
        previousVerificationStatus,
        newVerificationStatus: agent.verificationStatus,
        adminId: adminUser.id,
        reason
      }
    });

    return { agent: agent.toJSON() };
  }

  async function rejectAgent(agentId, payload, adminUser, requestId) {
    if (adminUser?.role !== 'admin') {
      throw new ForbiddenError('Only administrators can reject agents');
    }
    const agent = await Agent.findById(agentId);
    if (!agent) {
      throw new NotFoundError('Agent not found');
    }
    if (agent.verificationStatus !== 'pending') {
      throw new ValidationError(
        `Only pending agents can be rejected (current verification status: '${agent.verificationStatus}')`
      );
    }

    const previousStatus = agent.status;
    const previousVerificationStatus = agent.verificationStatus;
    const reason = payload.reason;

    agent.verificationStatus = 'rejected';
    agent.status = 'inactive';
    agent.rejectedAt = new Date();
    agent.rejectionReason = reason;
    agent.verifiedByUserId = adminUser.id;
    agent.trustScore = Number(Math.min(agent.trustScore ?? 0.5, 0.2).toFixed(4));

    appendVerificationHistory(agent, {
      action: 'rejected',
      previousStatus,
      newStatus: agent.status,
      previousVerificationStatus,
      newVerificationStatus: agent.verificationStatus,
      actorUser: adminUser,
      reason
    });

    await agent.save();

    await AuditLog.create({
      actorType: 'user',
      actorId: adminUser.id,
      action: 'agent.rejected',
      resourceType: 'agent',
      resourceId: agent._id,
      requestId,
      metadata: {
        agentId: agent._id.toString(),
        previousStatus,
        newStatus: agent.status,
        previousVerificationStatus,
        newVerificationStatus: agent.verificationStatus,
        adminId: adminUser.id,
        reason
      }
    });

    return { agent: agent.toJSON() };
  }

  async function suspendAgent(agentId, payload, adminUser, requestId) {
    if (adminUser?.role !== 'admin') {
      throw new ForbiddenError('Only administrators can suspend agents');
    }
    const agent = await Agent.findById(agentId);
    if (!agent) {
      throw new NotFoundError('Agent not found');
    }
    if (agent.verificationStatus !== 'verified' || !['active', 'inactive'].includes(agent.status)) {
      throw new ValidationError(
        `Only approved active/inactive agents can be suspended (status: '${agent.status}', verification: '${agent.verificationStatus}')`
      );
    }

    const previousStatus = agent.status;
    const previousVerificationStatus = agent.verificationStatus;
    const reason = payload.reason;

    agent.status = 'suspended';
    agent.suspendedAt = new Date();
    agent.suspensionReason = reason;

    appendVerificationHistory(agent, {
      action: 'suspended',
      previousStatus,
      newStatus: agent.status,
      previousVerificationStatus,
      newVerificationStatus: agent.verificationStatus,
      actorUser: adminUser,
      reason
    });

    await agent.save();

    await AuditLog.create({
      actorType: 'user',
      actorId: adminUser.id,
      action: 'agent.suspended',
      resourceType: 'agent',
      resourceId: agent._id,
      requestId,
      metadata: {
        agentId: agent._id.toString(),
        previousStatus,
        newStatus: agent.status,
        previousVerificationStatus,
        newVerificationStatus: agent.verificationStatus,
        adminId: adminUser.id,
        reason
      }
    });

    return { agent: agent.toJSON() };
  }

  async function reactivateAgent(agentId, payload = {}, adminUser, requestId) {
    if (adminUser?.role !== 'admin') {
      throw new ForbiddenError('Only administrators can reactivate suspended agents');
    }
    const agent = await Agent.findById(agentId);
    if (!agent) {
      throw new NotFoundError('Agent not found');
    }
    if (agent.verificationStatus !== 'verified' || agent.status !== 'suspended') {
      throw new ValidationError(
        `Only suspended verified agents can be reactivated (status: '${agent.status}', verification: '${agent.verificationStatus}')`
      );
    }

    const previousStatus = agent.status;
    const previousVerificationStatus = agent.verificationStatus;
    const reason = payload.reason || 'Suspended agent reactivated by administrator';

    agent.status = 'active';
    agent.suspendedAt = null;
    agent.suspensionReason = null;

    appendVerificationHistory(agent, {
      action: 'reactivated',
      previousStatus,
      newStatus: agent.status,
      previousVerificationStatus,
      newVerificationStatus: agent.verificationStatus,
      actorUser: adminUser,
      reason
    });

    await agent.save();

    await AuditLog.create({
      actorType: 'user',
      actorId: adminUser.id,
      action: 'agent.reactivated',
      resourceType: 'agent',
      resourceId: agent._id,
      requestId,
      metadata: {
        agentId: agent._id.toString(),
        previousStatus,
        newStatus: agent.status,
        previousVerificationStatus,
        newVerificationStatus: agent.verificationStatus,
        adminId: adminUser.id,
        reason
      }
    });

    return { agent: agent.toJSON() };
  }

  async function getVerificationHistory(agentId, user) {
    const agent = await Agent.findById(agentId).populate('verificationHistory.adminId', 'name email role');
    if (!agent) {
      throw new NotFoundError('Agent not found');
    }
    assertOwnerOrAdmin(agent, user);

    const history = [...(agent.verificationHistory || [])]
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
      .map((entry) => ({
        id: entry._id?.toString(),
        agentId: (entry.agentId || agent._id).toString(),
        action: entry.action,
        previousStatus: entry.previousStatus,
        newStatus: entry.newStatus,
        previousVerificationStatus: entry.previousVerificationStatus,
        newVerificationStatus: entry.newVerificationStatus,
        adminId: entry.adminId?._id?.toString() || entry.adminId?.toString() || null,
        adminName: entry.adminId?.name || null,
        adminEmail: entry.adminId?.email || entry.adminEmail || null,
        reason: entry.reason || null,
        timestamp: entry.timestamp
      }));

    return {
      agentId: agent._id.toString(),
      companyName: agent.companyName,
      status: agent.status,
      verificationStatus: agent.verificationStatus,
      verifiedAt: agent.verifiedAt,
      rejectedAt: agent.rejectedAt,
      rejectionReason: agent.rejectionReason,
      suspendedAt: agent.suspendedAt,
      suspensionReason: agent.suspensionReason,
      verificationHistory: history
    };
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
      if (
        agent.verificationStatus !== 'verified' ||
        agent.status === 'blocked' ||
        agent.status === 'suspended'
      ) {
        throw new ForbiddenError(
          'Agent must be verified and not blocked or suspended before owner activation changes'
        );
      }
    }

    const previousStatus = agent.status;
    const previousVerificationStatus = agent.verificationStatus;
    let action = 'status_changed';

    if (payload.verificationStatus !== undefined) {
      agent.verificationStatus = payload.verificationStatus;
      if (payload.verificationStatus === 'verified') {
        agent.verifiedAt = new Date();
        agent.verifiedByUserId = user.id;
        agent.rejectedAt = null;
        agent.rejectionReason = null;
        agent.suspendedAt = null;
        agent.suspensionReason = null;
        agent.trustScore = Number(Math.max(agent.trustScore ?? 0.5, 0.7).toFixed(4));
        if (payload.status === undefined && (agent.status === 'pending' || agent.status === 'suspended')) {
          agent.status = 'active';
        }
        action = previousStatus === 'suspended' ? 'reactivated' : 'approved';
      } else if (payload.verificationStatus === 'rejected') {
        agent.rejectedAt = new Date();
        agent.rejectionReason = payload.reason || 'Rejected by administrator';
        agent.trustScore = Number(Math.min(agent.trustScore ?? 0.5, 0.2).toFixed(4));
        if (payload.status === undefined && agent.status !== 'blocked') {
          agent.status = 'inactive';
        }
        action = 'rejected';
      }
    }

    if (payload.status !== undefined) {
      if (
        payload.status === 'active' &&
        payload.verificationStatus === undefined &&
        agent.verificationStatus !== 'verified'
      ) {
        throw new ValidationError('Agent must be verified before transitioning status to active');
      }
      agent.status = payload.status;
      if (payload.status === 'suspended') {
        agent.suspendedAt = new Date();
        agent.suspensionReason = payload.reason || 'Suspended by administrator';
        action = 'suspended';
      } else if (payload.status === 'blocked') {
        agent.trustScore = Number(Math.min(agent.trustScore ?? 0.5, 0.15).toFixed(4));
        action = 'blocked';
      } else if (payload.status === 'active' && previousStatus === 'suspended') {
        agent.suspendedAt = null;
        agent.suspensionReason = null;
        action = 'reactivated';
      }
    }

    appendVerificationHistory(agent, {
      action,
      previousStatus,
      newStatus: agent.status,
      previousVerificationStatus,
      newVerificationStatus: agent.verificationStatus,
      actorUser: user,
      reason: payload.reason || null
    });

    await agent.save();

    await AuditLog.create({
      actorType: 'user',
      actorId: user.id,
      action: 'agent.status_changed',
      resourceType: 'agent',
      resourceId: agent._id,
      requestId,
      metadata: {
        previousStatus,
        newStatus: agent.status,
        previousVerificationStatus,
        newVerificationStatus: agent.verificationStatus,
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
    if (
      agent.verificationStatus !== 'verified' ||
      ['pending', 'suspended', 'blocked'].includes(agent.status)
    ) {
      throw new ForbiddenError(
        'Agent must be approved and not suspended or blocked before rotating API keys'
      );
    }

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
    if (
      agent.verificationStatus !== 'verified' ||
      ['pending', 'suspended', 'blocked'].includes(agent.status)
    ) {
      throw new ForbiddenError(
        'Agent must be approved and not suspended or blocked before rotating webhook secrets'
      );
    }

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
    listPendingAgents,
    getAgentById,
    updateAgent,
    updateAgentStatus,
    approveAgent,
    rejectAgent,
    suspendAgent,
    reactivateAgent,
    getVerificationHistory,
    rotateAgentKey,
    rotateWebhookSecret,
    getAgentSubscription,
    updateAgentSubscription
  };
}
