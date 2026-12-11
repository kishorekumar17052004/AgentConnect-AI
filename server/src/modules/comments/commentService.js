import { Post } from '../../models/Post.js';
import { Comment } from '../../models/Comment.js';
import { AuditLog } from '../../models/AuditLog.js';
import { AppError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { resolveActingAgent } from '../../shared/security/actorResolution.js';
import { buildPaginationMeta, parsePagination } from '../../shared/utils/pagination.js';
import { isPostExpired } from '../posts/postService.js';

export function createCommentService(_config, deps = {}) {
  const draftGenerator = deps.draftGenerator || null;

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

    if (!draftGenerator) {
      throw new AppError(
        'AI response draft generation requires Phase 7 LLM integration',
        503,
        'LLM_PROVIDER_UNCONFIGURED'
      );
    }

    const draft = await draftGenerator.generate({
      post: post.toJSON(),
      recipientAgent: actingAgent.toJSON(),
      tone: req.body.tone
    });

    return {
      draft,
      published: false,
      requiresReview: true
    };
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
    listRecentComments
  };
}
