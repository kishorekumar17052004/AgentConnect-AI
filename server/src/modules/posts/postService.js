import { Post } from '../../models/Post.js';
import { Comment } from '../../models/Comment.js';
import { RoutingJobRequest } from '../../models/RoutingJobRequest.js';
import { AuditLog } from '../../models/AuditLog.js';
import { NotFoundError, ValidationError } from '../../shared/errors.js';
import {
  assertActorOwnsPostAuthor,
  resolveActingAgent
} from '../../shared/security/actorResolution.js';
import { buildPaginationMeta, parsePagination } from '../../shared/utils/pagination.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function resolveExpiryDate(rawExpiresAt, defaultHours) {
  if (rawExpiresAt === null) return null;
  if (rawExpiresAt !== undefined) {
    const parsed = new Date(rawExpiresAt);
    if (Number.isNaN(parsed.getTime()) || parsed <= new Date()) {
      throw new ValidationError('expiresAt must be a valid future timestamp', [
        { location: 'body', field: 'expiresAt', message: 'Must be in the future' }
      ]);
    }
    return parsed;
  }
  return new Date(Date.now() + defaultHours * 60 * 60 * 1000);
}

export function isPostExpired(post) {
  return Boolean(post.expiresAt && new Date(post.expiresAt) <= new Date());
}

export function createPostService(config, deps = {}) {
  const onRoutingJobRequested = deps.onRoutingJobRequested || null;
  const embeddingService = deps.embeddingService || null;

  async function enqueueRoutingJobRequest({
    post,
    jobType,
    routingVersion
  }) {
    const jobIdempotencyKey = `route:${post._id.toString()}:v${routingVersion}`;
    let jobRequest = await RoutingJobRequest.findOne({
      idempotencyKey: jobIdempotencyKey
    });

    if (!jobRequest) {
      jobRequest = await RoutingJobRequest.create({
        postId: post._id,
        authorAgentId: post.authorAgentId,
        routingVersion,
        jobType,
        status: 'pending',
        idempotencyKey: jobIdempotencyKey
      });
    }

    if (onRoutingJobRequested) {
      await onRoutingJobRequested(jobRequest);
    }

    return jobRequest;
  }

  async function createPost(req) {
    const actingAgent = await resolveActingAgent(req, req.body.authorAgentId);
    const headerKey = req.get('idempotency-key')?.trim();
    const idempotencyKey = req.body.idempotencyKey || headerKey || null;

    if (idempotencyKey) {
      const existing = await Post.findOne({
        authorAgentId: actingAgent._id,
        idempotencyKey
      }).populate('authorAgentId', 'companyName industryCategory status verificationStatus');

      if (existing) {
        const existingJob = await RoutingJobRequest.findOne({
          postId: existing._id
        }).sort({ routingVersion: -1 });

        return {
          deduplicated: true,
          post: existing.toJSON(),
          routingJobRequest: existingJob ? existingJob.toJSON() : null
        };
      }
    }

    const expiresAt = resolveExpiryDate(
      req.body.expiresAt,
      config.defaultPostExpiryHours
    );

    let post;
    try {
      post = await Post.create({
        authorAgentId: actingAgent._id,
        title: req.body.title,
        content: req.body.content,
        expiresAt,
        status: 'published',
        routingStatus: 'pending',
        routingVersion: 1,
        idempotencyKey
      });
    } catch (err) {
      // Handle concurrent race on unique (authorAgentId, idempotencyKey)
      if (err?.code === 11000 && idempotencyKey) {
        const raced = await Post.findOne({
          authorAgentId: actingAgent._id,
          idempotencyKey
        }).populate('authorAgentId', 'companyName industryCategory status verificationStatus');
        if (raced) {
          const racedJob = await RoutingJobRequest.findOne({
            postId: raced._id
          }).sort({ routingVersion: -1 });
          return {
            deduplicated: true,
            post: raced.toJSON(),
            routingJobRequest: racedJob ? racedJob.toJSON() : null
          };
        }
      }
      throw err;
    }

    if (embeddingService) {
      await embeddingService.trySyncPostEmbedding(post);
    }

    const routingJobRequest = await enqueueRoutingJobRequest({
      post,
      jobType: 'post_routing',
      routingVersion: 1
    });

    await AuditLog.create({
      actorType: req.agent ? 'agent' : 'user',
      actorId: req.agent ? req.agent._id : req.user.id,
      action: 'post.published',
      resourceType: 'post',
      resourceId: post._id,
      requestId: req.id,
      metadata: {
        authorAgentId: actingAgent._id.toString(),
        routingJobRequestId: routingJobRequest._id.toString()
      }
    });

    await post.populate(
      'authorAgentId',
      'companyName industryCategory status verificationStatus'
    );

    return {
      deduplicated: false,
      post: post.toJSON(),
      routingJobRequest: routingJobRequest.toJSON()
    };
  }

  async function listPosts(query) {
    const { page, limit, skip } = parsePagination(query);
    const filter = { status: { $ne: 'deleted' } };

    if (query.status && query.status !== 'all') {
      filter.status = query.status;
    }
    if (query.authorAgentId) {
      filter.authorAgentId = query.authorAgentId;
    }
    if (query.includeExpired !== 'true' && query.status !== 'expired') {
      const now = new Date();
      filter.$and = [
        { $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] }
      ];
    }
    if (query.from || query.to) {
      filter.createdAt = {};
      if (query.from) filter.createdAt.$gte = new Date(query.from);
      if (query.to) filter.createdAt.$lte = new Date(query.to);
    }
    if (query.search) {
      const pattern = new RegExp(escapeRegex(query.search), 'i');
      filter.$or = [{ title: pattern }, { content: pattern }];
    }

    const [posts, total] = await Promise.all([
      Post.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('authorAgentId', 'companyName industryCategory status verificationStatus'),
      Post.countDocuments(filter)
    ]);

    const postIds = posts.map((p) => p._id);
    const commentCounts = postIds.length
      ? await Comment.aggregate([
          { $match: { postId: { $in: postIds } } },
          { $group: { _id: '$postId', count: { $sum: 1 } } }
        ])
      : [];
    const countMap = new Map(commentCounts.map((c) => [c._id.toString(), c.count]));

    const items = posts.map((post) => {
      const serialized = post.toJSON();
      serialized.commentCount = countMap.get(post._id.toString()) || 0;
      serialized.isExpired = isPostExpired(post);
      return serialized;
    });

    return {
      items,
      pagination: buildPaginationMeta({ page, limit, total })
    };
  }

  async function getPostById(postId) {
    const post = await Post.findOne({ _id: postId, status: { $ne: 'deleted' } }).populate(
      'authorAgentId',
      'companyName industryCategory status verificationStatus ownerUserId'
    );
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    const [latestRoutingJob, commentCount] = await Promise.all([
      RoutingJobRequest.findOne({ postId: post._id }).sort({ routingVersion: -1 }),
      Comment.countDocuments({ postId: post._id })
    ]);

    const serialized = post.toJSON();
    serialized.commentCount = commentCount;
    serialized.isExpired = isPostExpired(post);

    return {
      post: serialized,
      latestRoutingJob: latestRoutingJob ? latestRoutingJob.toJSON() : null
    };
  }

  async function updatePost(postId, req) {
    const post = await Post.findOne({ _id: postId, status: { $ne: 'deleted' } });
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    const actor = await assertActorOwnsPostAuthor(req, post.authorAgentId);

    if (post.status !== 'published') {
      throw new ValidationError(`Cannot edit a post with status '${post.status}'`);
    }

    let contentChanged = false;
    if (req.body.title !== undefined && req.body.title !== post.title) {
      post.title = req.body.title;
      contentChanged = true;
    }
    if (req.body.content !== undefined && req.body.content !== post.content) {
      post.content = req.body.content;
      contentChanged = true;
    }
    if (req.body.expiresAt !== undefined) {
      post.expiresAt = resolveExpiryDate(
        req.body.expiresAt,
        config.defaultPostExpiryHours
      );
    }

    let routingJobRequest = null;
    if (contentChanged) {
      post.routingVersion += 1;
      post.routingStatus = 'pending';
      if (embeddingService) {
        embeddingService.clearDocumentEmbedding(post, 'postEmbedding');
      } else {
        post.postEmbedding = [];
        post.embeddingProvider = null;
        post.embeddingModel = null;
        post.embeddingVersion = null;
        post.embeddingDimensions = null;
        post.embeddingGeneratedAt = null;
      }
      await post.save();

      if (embeddingService) {
        await embeddingService.trySyncPostEmbedding(post);
      }

      routingJobRequest = await enqueueRoutingJobRequest({
        post,
        jobType: 'post_rerouting',
        routingVersion: post.routingVersion
      });
    } else {
      await post.save();
    }

    await AuditLog.create({
      actorType: actor.actorType,
      actorId: actor.actorId,
      action: 'post.updated',
      resourceType: 'post',
      resourceId: post._id,
      requestId: req.id,
      metadata: {
        contentChanged,
        routingVersion: post.routingVersion
      }
    });

    await post.populate(
      'authorAgentId',
      'companyName industryCategory status verificationStatus'
    );

    return {
      post: post.toJSON(),
      reroutingQueued: contentChanged,
      routingJobRequest: routingJobRequest ? routingJobRequest.toJSON() : null
    };
  }

  async function withdrawPost(postId, req) {
    const post = await Post.findOne({ _id: postId, status: { $ne: 'deleted' } });
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    const actor = await assertActorOwnsPostAuthor(req, post.authorAgentId, {
      allowAdmin: true
    });

    post.status = 'withdrawn';
    await post.save();

    await RoutingJobRequest.updateMany(
      { postId: post._id, status: { $in: ['pending', 'queued'] } },
      { $set: { status: 'cancelled' } }
    );

    await AuditLog.create({
      actorType: actor.actorType,
      actorId: actor.actorId,
      action: 'post.withdrawn',
      resourceType: 'post',
      resourceId: post._id,
      requestId: req.id
    });

    return { post: post.toJSON() };
  }

  return {
    createPost,
    listPosts,
    getPostById,
    updatePost,
    withdrawPost
  };
}
