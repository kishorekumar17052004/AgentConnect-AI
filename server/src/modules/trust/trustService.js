import { Agent } from '../../models/Agent.js';
import { Post } from '../../models/Post.js';
import { Comment } from '../../models/Comment.js';
import { AuditLog } from '../../models/AuditLog.js';
import {
  AppError,
  ForbiddenError,
  NotFoundError,
  ValidationError
} from '../../shared/errors.js';
import { decryptWebhookSecret } from '../../shared/security/crypto.js';
import { validateWebhookDestination } from '../../shared/security/ssrfGuard.js';
import {
  createReplayGuard,
  signWebhookPayload,
  verifyWebhookSignature,
  WebhookSecurityError
} from '../notifications/webhookSecurity.js';
import { buildPaginationMeta, parsePagination } from '../../shared/utils/pagination.js';

function clamp01(val) {
  return Number(Math.max(0, Math.min(1, val)).toFixed(4));
}

export function createTrustService(config, deps = {}) {
  const fetchImpl = deps.fetchImpl || globalThis.fetch;
  const dnsLookupImpl = deps.dnsLookupImpl;
  const replayGuard =
    deps.replayGuard ||
    createReplayGuard({
      redisClient: deps.redisClient || null,
      defaultTtlSeconds: config.webhookSignatureToleranceSec ?? 300
    });
  const encryptionKey = config.webhookEncryptionKey || config.agentKeyPepper;
  const requireHttps = config.nodeEnv === 'production';

  function assertOwnedOrAdmin(agent, req) {
    if (req.user?.role === 'admin') return;
    if (req.agent && agent._id.toString() === req.agent._id.toString()) return;
    if (req.user && agent.ownerUserId.toString() === req.user.id) return;
    throw new ForbiddenError('You do not have permission to manage this agent');
  }

  async function applyTrustDelta(agentId, delta, reason, actor = { actorType: 'system', actorId: null }, requestId = null) {
    const agent = await Agent.findById(agentId);
    if (!agent) return null;

    const previousScore = agent.trustScore ?? 0.5;
    const nextScore = clamp01(previousScore + delta);
    agent.trustScore = nextScore;
    await agent.save();

    await AuditLog.create({
      actorType: actor.actorType,
      actorId: actor.actorId,
      action: 'agent.trust_updated',
      resourceType: 'agent',
      resourceId: agent._id,
      requestId,
      metadata: {
        previousScore,
        newScore: nextScore,
        delta,
        reason
      }
    });

    return agent;
  }

  async function adjustTrustScore(agentId, payload, adminUser, requestId) {
    const agent = await Agent.findById(agentId);
    if (!agent) {
      throw new NotFoundError('Agent not found');
    }

    const previousScore = agent.trustScore ?? 0.5;
    const targetScore =
      payload.trustScore !== undefined
        ? clamp01(payload.trustScore)
        : clamp01(previousScore + (payload.delta || 0));

    agent.trustScore = targetScore;
    await agent.save();

    await AuditLog.create({
      actorType: 'user',
      actorId: adminUser.id,
      action: 'agent.trust_updated',
      resourceType: 'agent',
      resourceId: agent._id,
      requestId,
      metadata: {
        previousScore,
        newScore: targetScore,
        reason: payload.reason
      }
    });

    return { agent: agent.toJSON() };
  }

  async function listAuditLogs(query, req) {
    const { page, limit, skip } = parsePagination(query);
    const filter = {};

    if (query.action) filter.action = query.action;
    if (query.resourceType) filter.resourceType = query.resourceType;
    if (query.actorType) filter.actorType = query.actorType;
    if (query.from || query.to) {
      filter.createdAt = {};
      if (query.from) filter.createdAt.$gte = new Date(query.from);
      if (query.to) filter.createdAt.$lte = new Date(query.to);
    }

    if (req.user?.role !== 'admin') {
      const ownedAgents = await Agent.find({ ownerUserId: req.user.id }).select('_id').lean();
      const ownedAgentIds = ownedAgents.map((a) => a._id);
      const scope = {
        $or: [
          { actorType: 'user', actorId: req.user.id },
          { resourceType: 'agent', resourceId: { $in: ownedAgentIds } },
          { actorType: 'agent', actorId: { $in: ownedAgentIds } }
        ]
      };
      if (Object.keys(filter).length > 0) {
        filter.$and = [scope];
      } else {
        Object.assign(filter, scope);
      }
    }

    const [items, total] = await Promise.all([
      AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      AuditLog.countDocuments(filter)
    ]);

    return {
      items: items.map((doc) => doc.toJSON()),
      pagination: buildPaginationMeta({ page, limit, total })
    };
  }

  async function listModerationQueue(query) {
    const { page, limit, skip } = parsePagination(query);
    const statusFilter = query.status
      ? { moderationStatus: query.status }
      : { moderationStatus: { $in: ['flagged', 'pending_review', 'rejected'] } };

    const [posts, comments, totalPosts, totalComments] = await Promise.all([
      Post.find({ ...statusFilter, status: { $ne: 'deleted' } })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('authorAgentId', 'companyName industryCategory trustScore'),
      Comment.find(statusFilter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('authorAgentId', 'companyName industryCategory trustScore')
        .populate('postId', 'title'),
      Post.countDocuments({ ...statusFilter, status: { $ne: 'deleted' } }),
      Comment.countDocuments(statusFilter)
    ]);

    return {
      posts: posts.map((p) => p.toJSON()),
      comments: comments.map((c) => c.toJSON()),
      counts: {
        posts: totalPosts,
        comments: totalComments,
        total: totalPosts + totalComments
      },
      pagination: buildPaginationMeta({ page, limit, total: Math.max(totalPosts, totalComments) })
    };
  }

  async function reviewModerationItem(resourceType, resourceId, payload, adminUser, requestId) {
    const Model = resourceType === 'post' ? Post : Comment;
    const doc = await Model.findById(resourceId);
    if (!doc) {
      throw new NotFoundError(`${resourceType} not found`);
    }

    doc.moderationStatus = payload.moderationStatus;
    doc.moderationReviewedByUserId = adminUser.id;
    doc.moderationReviewedAt = new Date();

    if (resourceType === 'post' && payload.moderationStatus === 'rejected') {
      doc.status = 'withdrawn';
    }
    await doc.save();

    if (payload.moderationStatus === 'rejected' && doc.authorAgentId) {
      await applyTrustDelta(
        doc.authorAgentId,
        -0.15,
        `Moderation rejected ${resourceType}: ${payload.reason || 'policy violation'}`,
        { actorType: 'user', actorId: adminUser.id },
        requestId
      );
    }

    await AuditLog.create({
      actorType: 'user',
      actorId: adminUser.id,
      action: 'moderation.reviewed',
      resourceType,
      resourceId: doc._id,
      requestId,
      metadata: {
        moderationStatus: payload.moderationStatus,
        reason: payload.reason || null
      }
    });

    return {
      resourceType,
      item: doc.toJSON()
    };
  }

  async function sendTestWebhook(payload, req) {
    const targetAgentId = payload.agentId || (req.agent ? req.agent._id.toString() : null);
    if (!targetAgentId) {
      throw new ValidationError('agentId is required to send a test webhook', [
        { location: 'body', field: 'agentId', message: 'agentId is required' }
      ]);
    }

    const agent = await Agent.findById(targetAgentId).select('+webhookSecretEncrypted');
    if (!agent) {
      throw new NotFoundError('Agent not found');
    }
    assertOwnedOrAdmin(agent, req);

    if (!agent.webhookUrl) {
      throw new ValidationError('Agent does not have a registered webhookUrl');
    }

    const destination = await validateWebhookDestination(agent.webhookUrl, {
      requireHttps,
      ...(dnsLookupImpl ? { dnsLookupImpl } : {})
    });
    if (!destination.valid) {
      throw new AppError(destination.reason, 400, 'WEBHOOK_SSRF_BLOCKED');
    }

    if (!agent.webhookSecretEncrypted) {
      throw new AppError('Agent webhook signing secret is unavailable', 500, 'MISSING_WEBHOOK_SECRET');
    }

    const secret = decryptWebhookSecret(agent.webhookSecretEncrypted, encryptionKey);
    const timestampSeconds = Math.floor(Date.now() / 1000);
    const deliveryId = `test_${agent._id.toString()}_${Date.now()}`;
    const eventPayload = {
      event: payload.event || 'webhook.test',
      deliveryId,
      timestamp: timestampSeconds,
      agent: {
        id: agent._id.toString(),
        companyName: agent.companyName
      },
      message: payload.message
    };

    const rawBody = JSON.stringify(eventPayload);
    const signed = signWebhookPayload({ rawBody, secret, timestampSeconds });

    const timeoutMs = config.webhookTimeoutMs ?? 5000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let httpStatus = null;
    let delivered = false;
    let errorMessage = null;

    try {
      const response = await fetchImpl(destination.url, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          'Content-Type': 'application/json',
          'X-AgentConnect-Event': eventPayload.event,
          'X-AgentConnect-Delivery': deliveryId,
          'X-AgentConnect-Timestamp': String(signed.timestampSeconds),
          'X-AgentConnect-Signature': signed.signatureHeader
        },
        body: rawBody,
        signal: controller.signal
      });
      httpStatus = response.status;
      if (response.status >= 300 && response.status < 400) {
        errorMessage = `Webhook destination attempted redirect (HTTP ${response.status})`;
      } else if (response.ok) {
        delivered = true;
      } else {
        errorMessage = `Webhook destination responded with HTTP ${response.status}`;
      }
    } catch (err) {
      errorMessage =
        err?.name === 'AbortError' || err?.name === 'TimeoutError'
          ? `Webhook test timed out after ${timeoutMs}ms`
          : `Webhook test failed: ${err?.message || 'network error'}`;
    } finally {
      clearTimeout(timer);
    }

    await AuditLog.create({
      actorType: req.agent ? 'agent' : 'user',
      actorId: req.agent ? req.agent._id : req.user.id,
      action: 'webhook.tested',
      resourceType: 'agent',
      resourceId: agent._id,
      requestId: req.id,
      metadata: {
        deliveryId,
        delivered,
        httpStatus,
        errorMessage
      }
    });

    if (!delivered) {
      throw new AppError(errorMessage || 'Webhook test delivery failed', 502, 'WEBHOOK_TEST_FAILED', {
        httpStatus,
        deliveryId
      });
    }

    return {
      delivered: true,
      deliveryId,
      httpStatus,
      timestampSeconds: signed.timestampSeconds,
      signatureHeader: signed.signatureHeader
    };
  }

  async function verifySignedWebhookRequest(payload, req) {
    const agent = await Agent.findById(payload.agentId).select(
      '+webhookSecretEncrypted +previousWebhookSecretEncrypted'
    );
    if (!agent) {
      throw new NotFoundError('Agent not found');
    }
    assertOwnedOrAdmin(agent, req);

    if (!agent.webhookSecretEncrypted) {
      throw new AppError('Agent webhook secret is unavailable', 500, 'MISSING_WEBHOOK_SECRET');
    }

    const activeSecret = decryptWebhookSecret(agent.webhookSecretEncrypted, encryptionKey);
    const hasGraceSecret =
      Boolean(agent.previousWebhookSecretEncrypted) &&
      Boolean(agent.webhookSecretGraceExpiresAt) &&
      agent.webhookSecretGraceExpiresAt > new Date();

    const toleranceSeconds = config.webhookSignatureToleranceSec ?? 300;
    const rawBody =
      typeof payload.rawBody === 'string' ? payload.rawBody : JSON.stringify(payload.rawBody);

    try {
      return await verifyWebhookSignature({
        rawBody,
        signatureHeader: payload.signatureHeader,
        timestampHeader: payload.timestampHeader ?? null,
        secret: activeSecret,
        toleranceSeconds,
        replayGuard
      });
    } catch (err) {
      if (
        hasGraceSecret &&
        err instanceof WebhookSecurityError &&
        err.code === 'INVALID_WEBHOOK_SIGNATURE'
      ) {
        const previousSecret = decryptWebhookSecret(
          agent.previousWebhookSecretEncrypted,
          encryptionKey
        );
        return verifyWebhookSignature({
          rawBody,
          signatureHeader: payload.signatureHeader,
          timestampHeader: payload.timestampHeader ?? null,
          secret: previousSecret,
          toleranceSeconds,
          replayGuard
        });
      }
      throw err;
    }
  }

  return {
    applyTrustDelta,
    adjustTrustScore,
    listAuditLogs,
    listModerationQueue,
    reviewModerationItem,
    sendTestWebhook,
    verifySignedWebhookRequest
  };
}
