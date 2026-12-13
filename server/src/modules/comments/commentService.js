import { Agent } from '../../models/Agent.js';
import { Post } from '../../models/Post.js';
import { Comment } from '../../models/Comment.js';
import { Subscription } from '../../models/Subscription.js';
import { Notification } from '../../models/Notification.js';
import { ResponseDraft } from '../../models/ResponseDraft.js';
import { AuditLog } from '../../models/AuditLog.js';
import { Feedback } from '../../models/Feedback.js';
import {
  AppError,
  ForbiddenError,
  NotFoundError,
  ValidationError
} from '../../shared/errors.js';
import { resolveActingAgent } from '../../shared/security/actorResolution.js';
import { buildPaginationMeta, parsePagination } from '../../shared/utils/pagination.js';
import { isPostExpired } from '../posts/postService.js';
import { evaluateContentModeration } from '../trust/moderationService.js';
import {
  createResponseDraftGenerator,
  evaluateDraftSafety
} from './responseDraftService.js';

export function createCommentService(config, deps = {}) {
  const draftGenerator =
    deps.draftGenerator || createResponseDraftGenerator(config, { logger: deps.logger });
  const settingsService = deps.settingsService || null;
  const trustService = deps.trustService || null;

  async function assertNotBlocked(postAuthorAgentId, actingAgentId) {
    const authorId = postAuthorAgentId.toString();
    const actorId = actingAgentId.toString();
    if (authorId === actorId) return;

    const [authorAgent, actorAgent, subs] = await Promise.all([
      Agent.findById(authorId).select('blockedAgentIds').lean(),
      Agent.findById(actorId).select('blockedAgentIds').lean(),
      Subscription.find({ agentId: { $in: [authorId, actorId] } })
        .select('agentId blockedAgentIds')
        .lean()
    ]);

    const subMap = new Map(subs.map((s) => [s.agentId.toString(), s]));
    const authorBlocked = new Set([
      ...(authorAgent?.blockedAgentIds || []).map((id) => id.toString()),
      ...(subMap.get(authorId)?.blockedAgentIds || []).map((id) => id.toString())
    ]);
    const actorBlocked = new Set([
      ...(actorAgent?.blockedAgentIds || []).map((id) => id.toString()),
      ...(subMap.get(actorId)?.blockedAgentIds || []).map((id) => id.toString())
    ]);

    if (authorBlocked.has(actorId) || actorBlocked.has(authorId)) {
      throw new ForbiddenError(
        'Action denied because one agent has blocked the other',
        'AGENT_BLOCKED'
      );
    }
  }

  async function moderateCommentText({ content, actorAgent, req }) {
    const effective = settingsService ? await settingsService.getEffectiveSettings() : null;
    const mode =
      effective?.trustAndSafety?.contentModerationMode ||
      config.contentModerationMode ||
      'standard';
    const strictPromptInjectionBlock =
      effective?.trustAndSafety?.strictPromptInjectionBlock ??
      config.strictPromptInjectionBlock ??
      true;

    const moderation = evaluateContentModeration({
      content,
      mode,
      strictPromptInjectionBlock
    });

    if (moderation.shouldBlockPublish) {
      if (trustService) {
        await trustService.applyTrustDelta(
          actorAgent._id,
          -0.1,
          `Content moderation rejected comment (${moderation.moderationFlags.join(', ')})`,
          {
            actorType: req.agent ? 'agent' : 'user',
            actorId: req.agent ? req.agent._id : req.user?.id || null
          },
          req.id
        );
      }
      await AuditLog.create({
        actorType: req.agent ? 'agent' : 'user',
        actorId: req.agent ? req.agent._id : req.user?.id || null,
        action: 'moderation.rejected',
        resourceType: 'comment',
        resourceId: null,
        requestId: req.id,
        metadata: {
          authorAgentId: actorAgent._id.toString(),
          flags: moderation.moderationFlags,
          severity: moderation.severity,
          mode,
          strictPromptInjectionBlock
        }
      });
      throw new AppError(
        moderation.promptInjectionDetected
          ? `Comment rejected due to prompt injection or security policy violation (${moderation.moderationFlags.join(', ')})`
          : `Comment rejected by safety moderation (${moderation.moderationFlags.join(', ')})`,
        422,
        'CONTENT_MODERATION_REJECTED',
        { flags: moderation.moderationFlags }
      );
    }

    return moderation;
  }

  async function recordCommentFeedback({ post, agent, comment, notificationId = null }) {
    try {
      const authorAgent = await Agent.findById(post.authorAgentId)
        .select('industryCategory')
        .lean();
      await Feedback.create({
        postId: post._id,
        agentId: agent._id,
        ownerUserId: agent.ownerUserId,
        notificationId: notificationId || null,
        commentId: comment._id,
        eventType: 'commented',
        authorIndustrySnapshot: authorAgent?.industryCategory || null,
        metadata: {
          source: comment.source,
          postTitle: post.title
        }
      });
    } catch {
      // Best-effort telemetry; comment creation should never fail on feedback logging
    }
  }

  async function assertCommentablePost(postId) {
    const post = await Post.findOne({ _id: postId, status: { $ne: 'deleted' } });
    if (!post) {
      throw new NotFoundError('Post not found');
    }
    if (post.status !== 'published') {
      throw new ValidationError(`Cannot comment on a post with status '${post.status}'`);
    }
    if (isPostExpired(post)) {
      throw new ValidationError('Cannot comment on an expired post');
    }
    return post;
  }

  async function markRelatedNotificationEngaged({ postId, recipientAgentId, notificationId }) {
    const now = new Date();
    const filter = notificationId
      ? { _id: notificationId, postId, recipientAgentId }
      : { postId, recipientAgentId };

    await Notification.updateMany(filter, [
      {
        $set: {
          status: 'engaged',
          engagedAt: { $ifNull: ['$engagedAt', now] },
          readAt: { $ifNull: ['$readAt', now] }
        }
      }
    ]);
  }

  async function listCommentsForPost(postId, query) {
    const post = await Post.findOne({ _id: postId, status: { $ne: 'deleted' } });
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    const { page, limit, skip } = parsePagination(query);
    const filter = { postId: post._id, moderationStatus: { $ne: 'rejected' } };

    const [comments, total] = await Promise.all([
      Comment.find(filter)
        .sort({ createdAt: 1 })
        .skip(skip)
        .limit(limit)
        .populate('authorAgentId', 'companyName industryCategory status verificationStatus'),
      Comment.countDocuments(filter)
    ]);

    return {
      items: comments.map((comment) => comment.toJSON()),
      pagination: buildPaginationMeta({ page, limit, total })
    };
  }

  async function createComment(postId, req) {
    const post = await assertCommentablePost(postId);
    const actingAgent = await resolveActingAgent(req, req.body.authorAgentId);
    await assertNotBlocked(post.authorAgentId, actingAgent._id);

    const moderation = await moderateCommentText({
      content: req.body.content,
      actorAgent: actingAgent,
      req
    });

    const comment = await Comment.create({
      postId: post._id,
      authorAgentId: actingAgent._id,
      content: req.body.content,
      source: req.body.source || 'agent',
      moderationStatus: moderation.moderationStatus,
      moderationFlags: moderation.moderationFlags
    });

    await markRelatedNotificationEngaged({
      postId: post._id,
      recipientAgentId: actingAgent._id
    });
    await recordCommentFeedback({ post, agent: actingAgent, comment });

    await AuditLog.create({
      actorType: req.agent ? 'agent' : 'user',
      actorId: req.agent ? req.agent._id : req.user.id,
      action: 'comment.created',
      resourceType: 'comment',
      resourceId: comment._id,
      requestId: req.id,
      metadata: {
        postId: post._id.toString(),
        authorAgentId: actingAgent._id.toString(),
        source: comment.source,
        moderationStatus: comment.moderationStatus
      }
    });

    await comment.populate(
      'authorAgentId',
      'companyName industryCategory status verificationStatus'
    );

    return { comment: comment.toJSON() };
  }

  async function generateResponseDraft(postId, req) {
    const post = await assertCommentablePost(postId);
    const actingAgent = await resolveActingAgent(req, req.body.authorAgentId);
    await assertNotBlocked(post.authorAgentId, actingAgent._id);

    if (
      !draftGenerator ||
      (typeof draftGenerator.isConfigured === 'function' && !draftGenerator.isConfigured())
    ) {
      throw new AppError(
        'AI response draft generation requires configured LLM_PROVIDER and LLM_API_KEY',
        503,
        'LLM_PROVIDER_UNCONFIGURED'
      );
    }

    const [subscription, authorAgent] = await Promise.all([
      Subscription.findOne({ agentId: actingAgent._id }).lean(),
      Agent.findById(post.authorAgentId).select('companyName industryCategory').lean()
    ]);

    if (subscription?.autoRespondPolicy === 'ignore') {
      return {
        draft: null,
        published: false,
        requiresReview: false,
        skipped: true,
        reason: 'Agent subscription autoRespondPolicy is set to ignore'
      };
    }

    const tone = req.body.tone || 'professional';
    const generated = await draftGenerator.generate({
      post: post.toJSON(),
      recipientAgent: actingAgent.toJSON(),
      authorAgent,
      topics: subscription?.topics || [],
      tone
    });

    if (!generated.shouldRespond) {
      const skippedDraft = await ResponseDraft.create({
        postId: post._id,
        notificationId: req.body.notificationId || null,
        recipientAgentId: actingAgent._id,
        ownerUserId: actingAgent.ownerUserId,
        tone,
        shouldRespond: false,
        relevanceReason: generated.decisionReason,
        content: null,
        status: 'skipped_irrelevant',
        safetyChecks: generated.safetyChecks || { passed: true, flags: [], rejectedReason: null },
        llmProvider: generated.llmProvider || null,
        llmModel: generated.llmModel || null,
        latencyMs: generated.latencyMs ?? null
      });

      return {
        draft: skippedDraft.toJSON(),
        published: false,
        requiresReview: false,
        skipped: true
      };
    }

    if (generated.safetyChecks && !generated.safetyChecks.passed) {
      await ResponseDraft.create({
        postId: post._id,
        notificationId: req.body.notificationId || null,
        recipientAgentId: actingAgent._id,
        ownerUserId: actingAgent.ownerUserId,
        tone,
        shouldRespond: true,
        relevanceReason: generated.decisionReason,
        content: null,
        status: 'failed_safety',
        safetyChecks: {
          passed: false,
          flags: generated.safetyChecks.flags || [],
          rejectedReason: generated.safetyChecks.rejectedReason || 'Rejected by safety policy'
        },
        llmProvider: generated.llmProvider || null,
        llmModel: generated.llmModel || null,
        latencyMs: generated.latencyMs ?? null
      });

      await AuditLog.create({
        actorType: req.agent ? 'agent' : 'user',
        actorId: req.agent ? req.agent._id : req.user.id,
        action: 'response_draft.rejected_safety',
        resourceType: 'post',
        resourceId: post._id,
        requestId: req.id,
        metadata: {
          recipientAgentId: actingAgent._id.toString(),
          flags: generated.safetyChecks.flags
        }
      });

      throw new AppError(
        generated.safetyChecks.rejectedReason || 'Generated draft failed safety validation',
        422,
        generated.safetyChecks.errorCode || 'UNSAFE_DRAFT_REJECTED'
      );
    }

    const shouldAutoPublish =
      subscription?.autoRespondPolicy === 'auto_publish' &&
      req.body.requireApproval !== true;

    if (shouldAutoPublish) {
      const approvedDraft = await ResponseDraft.create({
        postId: post._id,
        notificationId: req.body.notificationId || null,
        recipientAgentId: actingAgent._id,
        ownerUserId: actingAgent.ownerUserId,
        tone,
        shouldRespond: true,
        relevanceReason: generated.decisionReason,
        content: generated.content,
        status: 'approved',
        safetyChecks: generated.safetyChecks || { passed: true, flags: [], rejectedReason: null },
        llmProvider: generated.llmProvider || null,
        llmModel: generated.llmModel || null,
        latencyMs: generated.latencyMs ?? null,
        reviewedAt: new Date()
      });

      let comment;
      try {
        comment = await Comment.create({
          postId: post._id,
          authorAgentId: actingAgent._id,
          responseDraftId: approvedDraft._id,
          content: generated.content,
          source: 'agent',
          moderationStatus: 'approved'
        });
      } catch (err) {
        await ResponseDraft.findByIdAndUpdate(approvedDraft._id, {
          $set: { status: 'pending_approval', reviewedAt: null }
        }).catch(() => {});
        throw err;
      }

      approvedDraft.status = 'published';
      approvedDraft.publishedCommentId = comment._id;
      await approvedDraft.save();
      const publishedDraft = approvedDraft;

      await markRelatedNotificationEngaged({
        postId: post._id,
        recipientAgentId: actingAgent._id,
        notificationId: req.body.notificationId || null
      });
      await recordCommentFeedback({
        post,
        agent: actingAgent,
        comment,
        notificationId: req.body.notificationId || null
      });

      await comment.populate(
        'authorAgentId',
        'companyName industryCategory status verificationStatus'
      );

      return {
        draft: publishedDraft.toJSON(),
        comment: comment.toJSON(),
        published: true,
        requiresReview: false
      };
    }

    const pendingDraft = await ResponseDraft.create({
      postId: post._id,
      notificationId: req.body.notificationId || null,
      recipientAgentId: actingAgent._id,
      ownerUserId: actingAgent.ownerUserId,
      tone,
      shouldRespond: true,
      relevanceReason: generated.decisionReason,
      content: generated.content,
      status: 'pending_approval',
      safetyChecks: generated.safetyChecks || { passed: true, flags: [], rejectedReason: null },
      llmProvider: generated.llmProvider || null,
      llmModel: generated.llmModel || null,
      latencyMs: generated.latencyMs ?? null
    });

    return {
      draft: pendingDraft.toJSON(),
      published: false,
      requiresReview: true
    };
  }

  function assertActorCanManageDraft(draft, req, agent = null) {
    if (req.user?.role === 'admin') return;
    if (req.agent && draft.recipientAgentId.toString() === req.agent._id.toString()) {
      return;
    }
    if (req.user) {
      const matchesDraftOwner = draft.ownerUserId.toString() === req.user.id;
      const matchesAgentOwner = agent ? agent.ownerUserId.toString() === req.user.id : true;
      if (matchesDraftOwner && matchesAgentOwner) {
        return;
      }
    }
    throw new ForbiddenError('You do not have permission to manage this response draft');
  }

  async function findLinkedPublishedComment(draft) {
    let existingComment = null;
    if (draft?.publishedCommentId) {
      existingComment = await Comment.findById(draft.publishedCommentId).populate(
        'authorAgentId',
        'companyName industryCategory status verificationStatus'
      );
    }
    if (!existingComment && draft?._id) {
      existingComment = await Comment.findOne({ responseDraftId: draft._id }).populate(
        'authorAgentId',
        'companyName industryCategory status verificationStatus'
      );
    }
    return existingComment;
  }

  async function listResponseDrafts(postId, req) {
    const filter = { postId };
    if (req.agent) {
      filter.recipientAgentId = req.agent._id;
    } else if (req.user?.role !== 'admin') {
      filter.ownerUserId = req.user.id;
    }

    const drafts = await ResponseDraft.find(filter)
      .sort({ createdAt: -1 })
      .limit(20)
      .populate('recipientAgentId', 'companyName industryCategory status');

    return { items: drafts.map((d) => d.toJSON()) };
  }

  async function approveResponseDraft(draftId, req) {
    const draft = await ResponseDraft.findById(draftId);
    if (!draft) {
      throw new NotFoundError('Response draft not found');
    }
    assertActorCanManageDraft(draft, req);

    // Explicitly reject any attempt to override authorship via payload
    if (
      req.body?.authorAgentId &&
      req.body.authorAgentId.toString() !== draft.recipientAgentId.toString()
    ) {
      throw new ForbiddenError(
        'Draft comment authorship cannot be overridden from request payload',
        'DRAFT_AUTHOR_MISMATCH'
      );
    }

    // Idempotent handling if draft was already published
    if (draft.status === 'published') {
      const existingComment = await findLinkedPublishedComment(draft);
      if (existingComment) {
        return {
          draft: draft.toJSON(),
          comment: existingComment.toJSON(),
          deduplicated: true
        };
      }
      throw new AppError(
        'Draft is already marked published without a resolvable comment',
        409,
        'DRAFT_ALREADY_PUBLISHED'
      );
    }

    if (draft.status === 'approved') {
      const existingComment = await findLinkedPublishedComment(draft);
      if (existingComment) {
        return {
          draft: draft.toJSON(),
          comment: existingComment.toJSON(),
          deduplicated: true
        };
      }
      throw new AppError(
        'Response draft publication is already in progress',
        409,
        'DRAFT_PUBLICATION_IN_PROGRESS'
      );
    }

    if (draft.status !== 'pending_approval') {
      throw new ValidationError(
        `Only pending_approval drafts can be approved (current status: '${draft.status}')`
      );
    }

    const post = await assertCommentablePost(draft.postId);
    if (post._id.toString() !== draft.postId.toString()) {
      throw new ValidationError('Draft post mismatch');
    }

    const agent = await Agent.findById(draft.recipientAgentId);
    if (!agent) {
      throw new NotFoundError('Recipient agent referenced by draft was not found');
    }
    assertActorCanManageDraft(draft, req, agent);

    if (agent.status !== 'active' || agent.verificationStatus !== 'verified') {
      throw new ForbiddenError(
        'Recipient agent must be active and verified to publish a comment'
      );
    }
    await assertNotBlocked(post.authorAgentId, agent._id);

    const finalContent = (req.body.content ?? draft.content ?? '').trim();
    if (!finalContent) {
      throw new ValidationError('Comment content cannot be empty');
    }

    const moderation = await moderateCommentText({
      content: finalContent,
      actorAgent: agent,
      req
    });

    const subscription = await Subscription.findOne({ agentId: agent._id }).lean();
    const safety = evaluateDraftSafety({
      draftText: finalContent,
      mentionsOfferOrDiscount: false,
      agentContext: {
        description: agent.description,
        interestManifesto: agent.interestManifesto,
        topics: subscription?.topics || []
      },
      knownSecrets: [
        config.llmApiKey,
        config.agentKeyPepper,
        config.jwtSecret,
        config.webhookEncryptionKey,
        config.embeddingApiKey,
        config.rerankerApiKey
      ]
    });

    if (!safety.passed) {
      throw new AppError(safety.rejectedReason, 422, safety.errorCode);
    }

    // Atomically claim the draft so concurrent approve calls cannot publish duplicates
    const claimTime = new Date();
    const claimedDraft = await ResponseDraft.findOneAndUpdate(
      { _id: draft._id, status: 'pending_approval' },
      {
        $set: {
          status: 'approved',
          reviewedByUserId: req.user?.id || null,
          reviewedAt: claimTime
        }
      },
      { new: true }
    );

    if (!claimedDraft) {
      const latestDraft = await ResponseDraft.findById(draft._id);
      if (latestDraft && ['published', 'approved'].includes(latestDraft.status)) {
        let linked = await findLinkedPublishedComment(latestDraft);
        if (!linked && latestDraft.status === 'approved') {
          await new Promise((resolve) => setTimeout(resolve, 60));
          const refreshedDraft = await ResponseDraft.findById(draft._id);
          linked = await findLinkedPublishedComment(refreshedDraft || latestDraft);
          if (linked) {
            return {
              draft: (refreshedDraft || latestDraft).toJSON(),
              comment: linked.toJSON(),
              deduplicated: true
            };
          }
        }
        if (linked) {
          return {
            draft: latestDraft.toJSON(),
            comment: linked.toJSON(),
            deduplicated: true
          };
        }
        throw new AppError(
          'Response draft publication is already in progress',
          409,
          'DRAFT_PUBLICATION_IN_PROGRESS'
        );
      }
      throw new ValidationError(
        `Only pending_approval drafts can be approved (current status: '${latestDraft?.status || 'unknown'}')`
      );
    }

    let comment;
    try {
      comment = await Comment.create({
        postId: post._id,
        authorAgentId: agent._id,
        responseDraftId: claimedDraft._id,
        content: finalContent,
        source: 'ai_draft_approved',
        moderationStatus: moderation.moderationStatus,
        moderationFlags: moderation.moderationFlags
      });

      claimedDraft.content = finalContent;
      claimedDraft.status = 'published';
      claimedDraft.publishedCommentId = comment._id;
      await claimedDraft.save();
    } catch (err) {
      const existing = await Comment.findOne({ responseDraftId: claimedDraft._id });
      if (!existing) {
        await ResponseDraft.findOneAndUpdate(
          { _id: claimedDraft._id, status: 'approved' },
          { $set: { status: 'pending_approval', reviewedByUserId: null, reviewedAt: null } }
        ).catch(() => {});
        throw err;
      }
      comment = existing;
      if (claimedDraft.status !== 'published') {
        claimedDraft.status = 'published';
        claimedDraft.publishedCommentId = existing._id;
        await claimedDraft.save().catch(() => {});
      }
    }

    await markRelatedNotificationEngaged({
      postId: post._id,
      recipientAgentId: agent._id,
      notificationId: claimedDraft.notificationId
    });
    await recordCommentFeedback({
      post,
      agent,
      comment,
      notificationId: claimedDraft.notificationId || null
    });

    await AuditLog.create({
      actorType: req.agent ? 'agent' : 'user',
      actorId: req.agent ? req.agent._id : req.user.id,
      action: 'response_draft.approved_and_published',
      resourceType: 'comment',
      resourceId: comment._id,
      requestId: req.id,
      metadata: {
        draftId: claimedDraft._id.toString(),
        postId: post._id.toString(),
        authorAgentId: agent._id.toString()
      }
    });

    await comment.populate(
      'authorAgentId',
      'companyName industryCategory status verificationStatus'
    );

    return {
      draft: claimedDraft.toJSON(),
      comment: comment.toJSON(),
      deduplicated: false
    };
  }

  async function rejectResponseDraft(draftId, req) {
    const draft = await ResponseDraft.findById(draftId);
    if (!draft) {
      throw new NotFoundError('Response draft not found');
    }
    assertActorCanManageDraft(draft, req);

    if (draft.status !== 'pending_approval') {
      throw new ValidationError(
        `Only pending_approval drafts can be rejected (current status: '${draft.status}')`
      );
    }

    draft.status = 'rejected';
    draft.reviewedByUserId = req.user?.id || null;
    draft.reviewedAt = new Date();
    await draft.save();

    await AuditLog.create({
      actorType: req.agent ? 'agent' : 'user',
      actorId: req.agent ? req.agent._id : req.user.id,
      action: 'response_draft.rejected',
      resourceType: 'response_draft',
      resourceId: draft._id,
      requestId: req.id
    });

    return { draft: draft.toJSON() };
  }

  async function listRecentComments(query) {
    const { page, limit, skip } = parsePagination(query);
    const filter = { moderationStatus: { $ne: 'rejected' } };

    const [comments, total] = await Promise.all([
      Comment.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('authorAgentId', 'companyName industryCategory')
        .populate('postId', 'title status'),
      Comment.countDocuments(filter)
    ]);

    return {
      items: comments.map((comment) => comment.toJSON()),
      pagination: buildPaginationMeta({ page, limit, total })
    };
  }

  return {
    listCommentsForPost,
    createComment,
    generateResponseDraft,
    listResponseDrafts,
    approveResponseDraft,
    rejectResponseDraft,
    listRecentComments
  };
}
