import crypto from 'node:crypto';
import { Agent } from '../../models/Agent.js';
import { Post } from '../../models/Post.js';
import { Subscription } from '../../models/Subscription.js';
import { RoutingJobRequest } from '../../models/RoutingJobRequest.js';
import { RoutingLog } from '../../models/RoutingLog.js';
import { DeadLetterRecord } from '../../models/DeadLetterRecord.js';
import { AuditLog } from '../../models/AuditLog.js';
import { ROUTING_QUEUE_NAME } from './routingQueue.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { isPostExpired } from '../posts/postService.js';
import { buildPaginationMeta, parsePagination } from '../../shared/utils/pagination.js';

function normalizeIndustry(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function idSetFromArray(ids) {
  return new Set((ids || []).map((id) => id.toString()));
}

export function createRoutingService(config, deps = {}) {
  const embeddingService = deps.embeddingService;
  const vectorSearchService = deps.vectorSearchService;
  const rerankerService = deps.rerankerService;
  const notificationService = deps.notificationService || null;
  const settingsService = deps.settingsService || null;
  const logger = deps.logger || null;

  /**
   * Stage 1: Hard metadata filtering before vector retrieval and reranking.
   */
  async function runStage1MetadataFilter(post, authorAgent, options = {}) {
    const startedAt = Date.now();
    const authorId = post.authorAgentId.toString();
    const authorIndustry = normalizeIndustry(authorAgent?.industryCategory);
    const minTrustScore = options.minAgentTrustScore ?? config.minAgentTrustScore ?? 0.2;

    const [allCandidates, authorSub] = await Promise.all([
      Agent.find({ _id: { $ne: post.authorAgentId } }).select(
        '_id companyName industryCategory status verificationStatus trustScore blockedAgentIds'
      ),
      Subscription.findOne({ agentId: post.authorAgentId }).lean()
    ]);

    const candidateIds = allCandidates.map((c) => c._id);
    const candidateSubs = candidateIds.length
      ? await Subscription.find({ agentId: { $in: candidateIds } }).lean()
      : [];
    const subsByAgentId = new Map(
      candidateSubs.map((sub) => [sub.agentId.toString(), sub])
    );

    const authorBlockedIds = new Set([
      ...idSetFromArray(authorAgent?.blockedAgentIds),
      ...idSetFromArray(authorSub?.blockedAgentIds)
    ]);

    const exclusionBreakdown = {
      inactive: 0,
      unverified: 0,
      lowTrust: 0,
      blocked: 0,
      optedOut: 0,
      excludedIndustry: 0,
      includedIndustryMismatch: 0
    };
    const eligibleAgentIds = [];

    for (const candidate of allCandidates) {
      const candidateId = candidate._id.toString();
      const sub = subsByAgentId.get(candidateId) || null;

      if (candidate.status !== 'active') {
        exclusionBreakdown.inactive += 1;
        continue;
      }

      if (candidate.verificationStatus !== 'verified') {
        exclusionBreakdown.unverified += 1;
        continue;
      }

      if ((candidate.trustScore ?? 0.5) < minTrustScore) {
        exclusionBreakdown.lowTrust += 1;
        continue;
      }

      const candidateBlockedIds = new Set([
        ...idSetFromArray(candidate.blockedAgentIds),
        ...idSetFromArray(sub?.blockedAgentIds)
      ]);

      if (authorBlockedIds.has(candidateId) || candidateBlockedIds.has(authorId)) {
        exclusionBreakdown.blocked += 1;
        continue;
      }

      if (sub && sub.notificationsEnabled === false) {
        exclusionBreakdown.optedOut += 1;
        continue;
      }

      if (sub && authorIndustry) {
        const excluded = (sub.excludedIndustries || []).map(normalizeIndustry);
        if (excluded.includes(authorIndustry)) {
          exclusionBreakdown.excludedIndustry += 1;
          continue;
        }

        const included = (sub.includedIndustries || [])
          .map(normalizeIndustry)
          .filter(Boolean);
        if (included.length > 0 && !included.includes(authorIndustry)) {
          exclusionBreakdown.includedIndustryMismatch += 1;
          continue;
        }
      }

      eligibleAgentIds.push(candidate._id);
    }

    const excludedCount = allCandidates.length - eligibleAgentIds.length;

    return {
      eligibleAgentIds,
      totalCandidatesChecked: allCandidates.length,
      eligibleCount: eligibleAgentIds.length,
      excludedCount,
      exclusionBreakdown,
      subsByAgentId,
      latencyMs: Date.now() - startedAt
    };
  }

  /**
   * Execute the 5-stage AI relevance routing pipeline for a post without sending notifications.
   */
  async function routePost(postOrId, options = {}) {
    const runStartedAt = Date.now();
    const post =
      typeof postOrId === 'string' ? await Post.findById(postOrId) : await Post.findById(postOrId?._id || postOrId);

    if (!post || post.status === 'deleted') {
      throw new NotFoundError('Post not found');
    }

    if (post.status !== 'published') {
      throw new ValidationError(`Cannot route post with status '${post.status}'`);
    }

    if (post.moderationStatus === 'rejected' || post.moderationStatus === 'pending_review') {
      throw new ValidationError(
        `Cannot route post with moderationStatus '${post.moderationStatus}'`
      );
    }

    if (isPostExpired(post)) {
      post.routingStatus = 'skipped_expired';
      await post.save();
      await RoutingJobRequest.updateMany(
        { postId: post._id, status: { $in: ['pending', 'queued', 'processing'] } },
        { $set: { status: 'cancelled' } }
      );
      return {
        postId: post._id.toString(),
        routingVersion: post.routingVersion,
        routingRunId: null,
        routingStatus: 'skipped_expired',
        selectedRecipients: [],
        logs: []
      };
    }

    const routingRunId = `run_${post._id.toString()}_v${post.routingVersion}_${crypto
      .randomUUID()
      .slice(0, 8)}`;

    post.routingStatus = 'processing';
    await post.save();

    const activeJob = await RoutingJobRequest.findOneAndUpdate(
      { postId: post._id, routingVersion: post.routingVersion },
      { $set: { status: 'processing' }, $inc: { attempts: 1 } },
      { new: true }
    );

    try {
      const authorAgent = await Agent.findById(post.authorAgentId).lean();

      const runtimeSettings = settingsService
        ? await settingsService.getEffectiveSettings()
        : null;

      // Stage 1: Metadata Filtering
      const stage1 = await runStage1MetadataFilter(post, authorAgent, {
        minAgentTrustScore:
          options.minAgentTrustScore ?? runtimeSettings?.trustAndSafety?.minAgentTrustScore
      });

      if (stage1.eligibleAgentIds.length === 0) {
        const diagnostics = {
          routingRunId,
          totalCandidatesChecked: stage1.totalCandidatesChecked,
          eligibleCount: 0,
          excludedCount: stage1.excludedCount,
          exclusionBreakdown: stage1.exclusionBreakdown,
          searchBackend: 'skipped_no_eligible_agents',
          retrievedCount: 0,
          rerankedCount: 0,
          selectedCount: 0,
          skippedReason: 'no_eligible_agents_after_metadata_filter',
          updatedAt: new Date().toISOString()
        };

        post.routingStatus = 'completed';
        await post.save();
        if (activeJob) {
          activeJob.status = 'completed';
          activeJob.lastError = null;
          activeJob.diagnostics = diagnostics;
          await activeJob.save();
        }

        if (options.auditActor) {
          await AuditLog.create({
            actorType: options.auditActor.actorType,
            actorId: options.auditActor.actorId,
            action: 'post.routed',
            resourceType: 'post',
            resourceId: post._id,
            requestId: options.requestId || null,
            metadata: {
              routingRunId,
              routingVersion: post.routingVersion,
              eligibleCount: 0,
              excludedCount: stage1.excludedCount,
              exclusionBreakdown: stage1.exclusionBreakdown,
              retrievedCount: 0,
              selectedCount: 0
            }
          });
        }

        if (logger) {
          logger.warn(
            {
              postId: post._id.toString(),
              routingRunId,
              routingVersion: post.routingVersion,
              exclusionBreakdown: stage1.exclusionBreakdown
            },
            'Routing completed with zero candidates after Stage 1 metadata filtering'
          );
        }

        return {
          postId: post._id.toString(),
          routingVersion: post.routingVersion,
          routingRunId,
          routingStatus: 'completed',
          stage1: {
            totalCandidatesChecked: stage1.totalCandidatesChecked,
            eligibleCount: 0,
            excludedCount: stage1.excludedCount,
            exclusionBreakdown: stage1.exclusionBreakdown,
            latencyMs: stage1.latencyMs
          },
          stage2: { searchBackend: 'skipped_no_eligible_agents', candidateCount: 0, latencyMs: 0 },
          stage3: { rerankedCount: 0, latencyMs: 0 },
          diagnostics,
          selectedRecipients: [],
          logs: [],
          totalLatencyMs: Date.now() - runStartedAt
        };
      }

      // Stage 2: Semantic Vector Search
      if (
        (!Array.isArray(post.postEmbedding) || post.postEmbedding.length === 0) &&
        embeddingService
      ) {
        await embeddingService.syncPostEmbedding(post);
      }

      const topK = options.topK ?? runtimeSettings?.routing?.vectorTopK ?? config.vectorTopK ?? 50;
      const stage2Result = await vectorSearchService.findSimilarAgentsForPost(post, {
        topK,
        eligibleAgentIds: stage1.eligibleAgentIds,
        allowLocalFallback: options.allowLocalFallback
      });

      const candidatesWithTopics = stage2Result.candidates.map((cand) => {
        const sub = stage1.subsByAgentId.get(cand.id);
        return {
          ...cand,
          topics: sub?.topics || [],
          minRelevanceScore: sub?.minRelevanceScore
        };
      });

      // Stage 3: Reranking
      const stage3StartedAt = Date.now();
      const reranked = await rerankerService.rerankCandidates({
        post: {
          title: post.title,
          content: post.content,
          industryCategory: authorAgent?.industryCategory || null
        },
        candidates: candidatesWithTopics,
        retrievalWeightOverride: options.retrievalWeight
      });
      const stage3LatencyMs = Date.now() - stage3StartedAt;

      // Stage 4: Routing Decision
      const explicitThreshold = options.relevanceThreshold;
      const baseThreshold =
        explicitThreshold ??
        runtimeSettings?.routing?.relevanceThreshold ??
        config.relevanceThreshold ??
        0.75;
      const maxRecipients =
        options.maxRecipients ??
        runtimeSettings?.routing?.maxRecipientsPerPost ??
        config.maxRecipientsPerPost ??
        5;
      const authorIdStr = post.authorAgentId.toString();

      const seenCandidates = new Set();
      const selectedRecipients = [];
      const logDocs = [];
      const modelVersion = [
        post.embeddingModel ? `${post.embeddingModel}@${post.embeddingVersion || 'v1'}` : null,
        reranked[0]?.rerankerModel || null
      ]
        .filter(Boolean)
        .join('+') || null;

      for (const candidate of reranked) {
        const candidateId = candidate.id.toString();
        if (candidateId === authorIdStr || seenCandidates.has(candidateId)) {
          continue;
        }
        seenCandidates.add(candidateId);

        const effectiveThreshold =
          explicitThreshold !== undefined
            ? explicitThreshold
            : Math.max(baseThreshold, candidate.minRelevanceScore ?? 0);

        let decision = 'rejected';
        let decisionReasonCode = 'below_threshold';

        if (candidate.finalScore >= effectiveThreshold) {
          if (selectedRecipients.length < maxRecipients) {
            decision = 'selected';
            decisionReasonCode = 'selected';
            selectedRecipients.push({
              candidateAgentId: candidateId,
              companyName: candidate.companyName,
              industryCategory: candidate.industryCategory,
              retrievalScore: candidate.retrievalScore,
              rerankScore: candidate.rerankScore,
              finalScore: candidate.finalScore,
              explanation: candidate.explanation
            });
          } else {
            decision = 'rejected';
            decisionReasonCode = 'recipient_cap_reached';
          }
        }

        logDocs.push({
          postId: post._id,
          routingVersion: post.routingVersion,
          routingRunId,
          candidateAgentId: candidate._id || candidate.id,
          retrievalScore: candidate.retrievalScore,
          rerankScore: candidate.rerankScore,
          finalScore: candidate.finalScore,
          decision,
          decisionReasonCode,
          explanation: candidate.explanation,
          modelVersion,
          latencyMs: stage3LatencyMs
        });
      }

      // Stage 5: Routing Logs
      const persistedLogs = logDocs.length > 0 ? await RoutingLog.insertMany(logDocs) : [];

      let notificationDispatch = null;
      if (
        notificationService &&
        selectedRecipients.length > 0 &&
        options.dispatchNotifications !== false
      ) {
        notificationDispatch = await notificationService.dispatchRoutingNotifications({
          post,
          selectedRecipients,
          routingRunId
        });
      }

      const diagnostics = {
        routingRunId,
        totalCandidatesChecked: stage1.totalCandidatesChecked,
        eligibleCount: stage1.eligibleCount,
        excludedCount: stage1.excludedCount,
        exclusionBreakdown: stage1.exclusionBreakdown,
        searchBackend: stage2Result.searchBackend,
        retrievedCount: stage2Result.candidates.length,
        rerankedCount: reranked.length,
        selectedCount: selectedRecipients.length,
        skippedReason:
          stage2Result.candidates.length === 0 ? 'no_vector_candidates' : null,
        updatedAt: new Date().toISOString()
      };

      post.routingStatus = 'completed';
      await post.save();
      if (activeJob) {
        activeJob.status = 'completed';
        activeJob.lastError = null;
        activeJob.diagnostics = diagnostics;
        await activeJob.save();
      }

      if (options.auditActor) {
        await AuditLog.create({
          actorType: options.auditActor.actorType,
          actorId: options.auditActor.actorId,
          action: 'post.routed',
          resourceType: 'post',
          resourceId: post._id,
          requestId: options.requestId || null,
          metadata: {
            routingRunId,
            routingVersion: post.routingVersion,
            eligibleCount: stage1.eligibleCount,
            retrievedCount: stage2Result.candidates.length,
            selectedCount: selectedRecipients.length
          }
        });
      }

      if (logger) {
        logger.info(
          {
            postId: post._id.toString(),
            routingRunId,
            routingVersion: post.routingVersion,
            searchBackend: stage2Result.searchBackend,
            stage1LatencyMs: stage1.latencyMs,
            stage2LatencyMs: stage2Result.latencyMs,
            stage3LatencyMs,
            selectedCount: selectedRecipients.length,
            loggedCount: persistedLogs.length
          },
          'Completed relevance routing run'
        );
      }

      return {
        postId: post._id.toString(),
        routingVersion: post.routingVersion,
        routingRunId,
        routingStatus: 'completed',
        stage1: {
          eligibleCount: stage1.eligibleCount,
          excludedCount: stage1.excludedCount,
          exclusionBreakdown: stage1.exclusionBreakdown,
          latencyMs: stage1.latencyMs
        },
        stage2: {
          searchBackend: stage2Result.searchBackend,
          candidateCount: stage2Result.candidates.length,
          latencyMs: stage2Result.latencyMs
        },
        stage3: {
          rerankedCount: reranked.length,
          latencyMs: stage3LatencyMs
        },
        diagnostics,
        selectedRecipients,
        notificationDispatch,
        logs: persistedLogs.map((l) => l.toJSON()),
        totalLatencyMs: Date.now() - runStartedAt
      };
    } catch (err) {
      post.routingStatus = 'failed';
      await post.save();
      if (activeJob) {
        activeJob.status = 'failed';
        activeJob.lastError = err.message;
        await activeJob.save();
      }
      throw err;
    }
  }

  async function processRoutingJob(jobRequestId, options = {}) {
    const job = await RoutingJobRequest.findById(jobRequestId);
    if (!job) {
      throw new NotFoundError('RoutingJobRequest not found');
    }
    if (job.status === 'cancelled' || job.status === 'completed') {
      return { skipped: true, status: job.status };
    }
    return routePost(job.postId.toString(), options);
  }

  async function assertActorCanAccessPostRouting(req, post) {
    if (req.user?.role === 'admin') return { actorType: 'user', actorId: req.user.id };

    if (req.agent) {
      if (req.agent._id.toString() !== post.authorAgentId.toString()) {
        throw new ForbiddenError('Only the publishing agent or owner can access post routing');
      }
      return { actorType: 'agent', actorId: req.agent._id };
    }

    const authorAgent = await Agent.findById(post.authorAgentId);
    if (!authorAgent || authorAgent.ownerUserId.toString() !== req.user?.id) {
      throw new ForbiddenError('Only the publishing agent owner or admin can access post routing');
    }
    return { actorType: 'user', actorId: req.user.id };
  }

  async function triggerPostRouting(postId, req) {
    const post = await Post.findOne({ _id: postId, status: { $ne: 'deleted' } });
    if (!post) {
      throw new NotFoundError('Post not found');
    }
    const actor = await assertActorCanAccessPostRouting(req, post);
    return routePost(post, {
      auditActor: actor,
      requestId: req.id
    });
  }

  async function getPostRoutingSummary(postId, req) {
    const post = await Post.findOne({ _id: postId, status: { $ne: 'deleted' } });
    if (!post) {
      throw new NotFoundError('Post not found');
    }
    await assertActorCanAccessPostRouting(req, post);

    const [latestJob, logs] = await Promise.all([
      RoutingJobRequest.findOne({ postId: post._id }).sort({ routingVersion: -1 }),
      RoutingLog.find({ postId: post._id })
        .sort({ createdAt: -1, finalScore: -1 })
        .populate('candidateAgentId', 'companyName industryCategory status')
    ]);

    return {
      post: post.toJSON(),
      latestRoutingJob: latestJob ? latestJob.toJSON() : null,
      logs: logs.map((l) => l.toJSON())
    };
  }

  async function listRoutingLogs(query, req) {
    const { page, limit, skip } = parsePagination(query);
    const filter = {};

    if (query.postId) filter.postId = query.postId;
    if (query.candidateAgentId) filter.candidateAgentId = query.candidateAgentId;
    if (query.decision) filter.decision = query.decision;
    if (query.routingRunId) filter.routingRunId = query.routingRunId;
    if (query.from || query.to) {
      filter.createdAt = {};
      if (query.from) filter.createdAt.$gte = new Date(query.from);
      if (query.to) filter.createdAt.$lte = new Date(query.to);
    }

    if (req.user?.role !== 'admin') {
      const ownedAgents = await Agent.find({ ownerUserId: req.user.id }).select('_id').lean();
      const ownedAgentIds = ownedAgents.map((a) => a._id);
      const ownedPosts = ownedAgentIds.length
        ? await Post.find({ authorAgentId: { $in: ownedAgentIds } }).select('_id').lean()
        : [];
      const ownedPostIds = ownedPosts.map((p) => p._id);

      const scopeFilter = {
        $or: [
          { candidateAgentId: { $in: ownedAgentIds } },
          { postId: { $in: ownedPostIds } }
        ]
      };
      if (Object.keys(filter).length > 0) {
        filter.$and = [scopeFilter];
      } else {
        Object.assign(filter, scopeFilter);
      }
    }

    const [logs, total] = await Promise.all([
      RoutingLog.find(filter)
        .sort({ createdAt: -1, finalScore: -1 })
        .skip(skip)
        .limit(limit)
        .populate('candidateAgentId', 'companyName industryCategory status')
        .populate('postId', 'title status routingStatus routingVersion'),
      RoutingLog.countDocuments(filter)
    ]);

    return {
      items: logs.map((l) => l.toJSON()),
      pagination: buildPaginationMeta({ page, limit, total })
    };
  }

  async function handleRoutingJobFailure(job, err) {
    const routingJobRequestId = job?.data?.routingJobRequestId;
    const postId = job?.data?.postId || null;
    const errorMessage = err?.message || 'Routing job failed after exhausting retries';

    if (routingJobRequestId) {
      await RoutingJobRequest.findByIdAndUpdate(routingJobRequestId, {
        $set: { status: 'failed', lastError: errorMessage }
      }).catch(() => {});
    }
    if (postId) {
      await Post.findByIdAndUpdate(postId, {
        $set: { routingStatus: 'failed' }
      }).catch(() => {});
    }

    await DeadLetterRecord.create({
      queueName: ROUTING_QUEUE_NAME,
      jobId: String(job?.id || `route-${routingJobRequestId || postId || Date.now()}`),
      jobName: String(job?.name || 'process-routing'),
      postId: postId || null,
      attemptsMade: job?.attemptsMade || 1,
      errorCode: err?.code || 'ROUTING_JOB_FAILED',
      errorMessage: String(errorMessage).slice(0, 1000),
      payloadSnapshot: job?.data || {},
      status: 'dead_lettered',
      failedAt: new Date()
    }).catch(() => {});

    await AuditLog.create({
      actorType: 'system',
      actorId: null,
      action: 'routing.job_failed',
      resourceType: 'post',
      resourceId: postId || null,
      metadata: {
        jobId: job?.id || null,
        routingJobRequestId: routingJobRequestId || null,
        attemptsMade: job?.attemptsMade || 1,
        error: errorMessage
      }
    }).catch(() => {});

    if (logger) {
      logger.error(
        {
          jobId: job?.id,
          routingJobRequestId,
          postId,
          attemptsMade: job?.attemptsMade,
          error: errorMessage
        },
        'Routing job moved to failed / dead-letter record'
      );
    }
  }

  return {
    runStage1MetadataFilter,
    routePost,
    processRoutingJob,
    handleRoutingJobFailure,
    triggerPostRouting,
    getPostRoutingSummary,
    listRoutingLogs
  };
}
