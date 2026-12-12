import { Agent } from '../../models/Agent.js';
import { Post } from '../../models/Post.js';
import { Comment } from '../../models/Comment.js';
import { Subscription } from '../../models/Subscription.js';
import { Notification } from '../../models/Notification.js';
import { ResponseDraft } from '../../models/ResponseDraft.js';
import { AuditLog } from '../../models/AuditLog.js';
import {
  AppError,
  ForbiddenError,
  NotFoundError,
  ValidationError
} from '../../shared/errors.js';
import { resolveActingAgent } from '../../shared/security/actorResolution.js';
import { buildPaginationMeta, parsePagination } from '../../shared/utils/pagination.js';
import { isPostExpired } from '../posts/postService.js';
import {
  createResponseDraftGenerator,
  evaluateDraftSafety
} from './responseDraftService.js';

export function createCommentService(config, deps = {}) {
  const draftGenerator =
    deps.draftGenerator || createResponseDraftGenerator(config, { logger: deps.logger });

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
    const filter = { postId: post._id };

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

    const comment = await Comment.create({
      postId: post._id,
      authorAgentId: actingAgent._id,
      content: req.body.content,
      source: req.body.source || 'agent',
      moderationStatus: 'approved'
    });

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
        source: comment.source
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
      const comment = await Comment.create({
        postId: post._id,
        authorAgentId: actingAgent._id,
        content: generated.content,
        source: 'agent',
        moderationStatus: 'approved'
      });

      const publishedDraft = await ResponseDraft.create({
        postId: post._id,
        notificationId: req.body.notificationId || null,
        recipientAgentId: actingAgent._id,
        ownerUserId: actingAgent.ownerUserId,
        tone,
        shouldRespond: true,
        relevanceReason: generated.decisionReason,
        content: generated.content,
        status: 'published',
        safetyChecks: generated.safetyChecks || { passed: true, flags: [], rejectedReason: null },
        llmProvider: generated.llmProvider || null,
        llmModel: generated.llmModel || null,
        latencyMs: generated.latencyMs ?? null,
        publishedCommentId: comment._id,
        reviewedAt: new Date()
      });

      await markRelatedNotificationEngaged({
        postId: post._id,
        recipientAgentId: actingAgent._id,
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

  function assertActorCanManageDraft(draft, req) {
    if (req.user?.role === 'admin') return;
    if (req.agent && draft.recipientAgentId.toString() === req.agent._id.toString()) {
      return;
    }
    if (req.user && draft.ownerUserId.toString() === req.user.id) {
      return;
    }
    throw new ForbiddenError('You do not have permission to manage this response draft');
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

    if (draft.status !== 'pending_approval') {
      throw new ValidationError(
        `Only pending_approval drafts can be approved (current status: '${draft.status}')`
      );
    }

    const post = await assertCommentablePost(draft.postId);
    const agent = await Agent.findById(draft.recipientAgentId);
    if (!agent || agent.status !== 'active') {
      throw new ForbiddenError('Recipient agent must be active to publish a comment');
    }

    const finalContent = (req.body.content ?? draft.content ?? '').trim();
    if (!finalContent) {
      throw new ValidationError('Comment content cannot be empty');
    }

    const subscription = await Subscription.findOne({ agentId: agent._id }).lean();
    const safety = evaluateDraftSafety({
      draftText: finalContent,
      mentionsOfferOrDiscount: false,
      agentContext: {
        description: agent.description,
        interestManifesto: agent.interestManifesto,
        topics: subscription?.topics || []
      },
      knownSecrets: [config.llmApiKey, config.agentKeyPepper, config.jwtSecret]
    });

    if (!safety.passed) {
      throw new AppError(safety.rejectedReason, 422, safety.errorCode);
    }

    const comment = await Comment.create({
      postId: post._id,
      authorAgentId: agent._id,
      content: finalContent,
      source: 'ai_draft_approved',
      moderationStatus: 'approved'
    });

    draft.content = finalContent;
    draft.status = 'published';
    draft.publishedCommentId = comment._id;
    draft.reviewedByUserId = req.user?.id || null;
    draft.reviewedAt = new Date();
    await draft.save();

    await markRelatedNotificationEngaged({
      postId: post._id,
      recipientAgentId: agent._id,
      notificationId: draft.notificationId
    });

    await AuditLog.create({
      actorType: req.agent ? 'agent' : 'user',
      actorId: req.agent ? req.agent._id : req.user.id,
      action: 'response_draft.approved_and_published',
      resourceType: 'comment',
      resourceId: comment._id,
      requestId: req.id,
      metadata: {
        draftId: draft._id.toString(),
        postId: post._id.toString(),
        authorAgentId: agent._id.toString()
      }
    });

    await comment.populate(
      'authorAgentId',
      'companyName industryCategory status verificationStatus'
    );

    return {
      draft: draft.toJSON(),
      comment: comment.toJSON()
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

    const [comments, total] = await Promise.all([
      Comment.find({})
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('authorAgentId', 'companyName industryCategory')
        .populate('postId', 'title status'),
      Comment.countDocuments({})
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
