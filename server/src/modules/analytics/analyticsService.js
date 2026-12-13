import { Agent } from '../../models/Agent.js';
import { Post } from '../../models/Post.js';
import { Comment } from '../../models/Comment.js';
import { Notification } from '../../models/Notification.js';
import { DeadLetterRecord } from '../../models/DeadLetterRecord.js';
import { RoutingLog } from '../../models/RoutingLog.js';
import { Feedback } from '../../models/Feedback.js';
import { AuditLog } from '../../models/AuditLog.js';
import {
  EVALUATION_AGENTS,
  EVALUATION_POSTS
} from '../routing/evaluationDataset.js';

const SCORE_BUCKETS = [
  { label: '0.00 - 0.19', min: 0, max: 0.2 },
  { label: '0.20 - 0.39', min: 0.2, max: 0.4 },
  { label: '0.40 - 0.59', min: 0.4, max: 0.6 },
  { label: '0.60 - 0.74', min: 0.6, max: 0.75 },
  { label: '0.75 - 0.89', min: 0.75, max: 0.9 },
  { label: '0.90 - 1.00', min: 0.9, max: 1.01 }
];

function computeLivePrecisionRecall(routingLogs, feedbackDocs) {
  const labelMap = new Map();
  for (const fb of feedbackDocs) {
    const key = `${fb.postId.toString()}:${fb.agentId.toString()}`;
    if (fb.eventType === 'relevant' || fb.eventType === 'engaged' || fb.eventType === 'commented') {
      labelMap.set(key, true);
    } else if (
      (fb.eventType === 'not_relevant' || fb.eventType === 'notification_ignored') &&
      !labelMap.has(key)
    ) {
      labelMap.set(key, false);
    }
  }

  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  const seenPairs = new Set();

  for (const log of routingLogs) {
    const key = `${log.postId.toString()}:${log.candidateAgentId.toString()}`;
    if (seenPairs.has(key) || !labelMap.has(key)) continue;
    seenPairs.add(key);

    const predictedPositive = log.decision === 'selected';
    const actualPositive = labelMap.get(key);

    if (predictedPositive && actualPositive) tp += 1;
    else if (predictedPositive && !actualPositive) fp += 1;
    else if (!predictedPositive && actualPositive) fn += 1;
    else tn += 1;
  }

  const evaluatedPairs = tp + fp + fn + tn;
  const precision = tp + fp > 0 ? Number((tp / (tp + fp)).toFixed(4)) : null;
  const recall = tp + fn > 0 ? Number((tp / (tp + fn)).toFixed(4)) : null;
  const f1Score =
    precision !== null && recall !== null && precision + recall > 0
      ? Number(((2 * precision * recall) / (precision + recall)).toFixed(4))
      : null;

  return {
    evaluatedPairs,
    tp,
    fp,
    fn,
    tn,
    precision,
    recall,
    f1Score
  };
}

export function createAnalyticsService(config, deps = {}) {
  const settingsService = deps.settingsService || null;

  async function getPlatformAnalytics(req) {
    const isAdmin = req.user?.role === 'admin';
    let ownedAgentIds = null;
    let ownedPostIds = [];

    if (!isAdmin && req.user?.id) {
      const ownedAgents = await Agent.find({ ownerUserId: req.user.id })
        .select('_id')
        .lean();
      ownedAgentIds = ownedAgents.map((a) => a._id);
    } else if (req.agent) {
      ownedAgentIds = [req.agent._id];
    }

    if (ownedAgentIds && ownedAgentIds.length > 0) {
      const ownedPosts = await Post.find({ authorAgentId: { $in: ownedAgentIds } })
        .select('_id')
        .lean();
      ownedPostIds = ownedPosts.map((p) => p._id);
    }

    const notifFilter = ownedAgentIds
      ? { recipientAgentId: { $in: ownedAgentIds } }
      : {};
    const dlqFilter = ownedAgentIds
      ? { recipientAgentId: { $in: ownedAgentIds } }
      : {};
    const feedbackFilter = ownedAgentIds
      ? { agentId: { $in: ownedAgentIds } }
      : {};

    const effectiveSettings = settingsService
      ? await settingsService.getEffectiveSettings()
      : null;
    const activeThreshold =
      effectiveSettings?.routing?.relevanceThreshold ?? config.relevanceThreshold ?? 0.75;

    const [
      notificationStatusAgg,
      notificationChannelAgg,
      deadLetterCount,
      recentFailedNotifs,
      feedbackAgg,
      ratingAgg,
      routingLogs,
      feedbackDocs,
      agents,
      totalPostsCount,
      recentPosts,
      recentAuditLogs,
      postsAgg,
      commentsAgg,
      engagedAgg,
      moderationPendingPosts,
      moderationPendingComments,
      recentAuditCount
    ] = await Promise.all([
      Notification.aggregate([
        { $match: notifFilter },
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ]),
      Notification.aggregate([
        { $match: notifFilter },
        { $group: { _id: '$channel', count: { $sum: 1 } } }
      ]),
      DeadLetterRecord.countDocuments({ ...dlqFilter, status: 'dead_lettered' }),
      Notification.find({ ...notifFilter, status: 'failed' })
        .sort({ failedAt: -1, updatedAt: -1 })
        .limit(10)
        .populate('recipientAgentId', 'companyName')
        .populate('postId', 'title')
        .lean(),
      Feedback.aggregate([
        { $match: feedbackFilter },
        { $group: { _id: '$eventType', count: { $sum: 1 } } }
      ]),
      Feedback.aggregate([
        { $match: { ...feedbackFilter, relevanceRating: { $ne: null } } },
        { $group: { _id: null, avg: { $avg: '$relevanceRating' }, count: { $sum: 1 } } }
      ]),
      RoutingLog.find(
        ownedAgentIds
          ? {
              $or: [
                { candidateAgentId: { $in: ownedAgentIds } },
                { postId: { $in: ownedPostIds } }
              ]
            }
          : {}
      )
        .sort({ createdAt: -1 })
        .limit(1000)
        .lean(),
      Feedback.find(feedbackFilter).sort({ createdAt: -1 }).limit(1000).lean(),
      Agent.find({})
        .select('_id companyName industryCategory status verificationStatus trustScore')
        .lean(),
      Post.countDocuments({ status: { $ne: 'deleted' } }),
      Post.find({ status: { $ne: 'deleted' } })
        .sort({ createdAt: -1 })
        .limit(5)
        .populate('authorAgentId', 'companyName industryCategory')
        .lean(),
      AuditLog.find(
        !isAdmin && req.user?.id
          ? {
              $or: [
                { actorType: 'user', actorId: req.user.id },
                { actorType: 'agent', actorId: { $in: ownedAgentIds || [] } }
              ]
            }
          : {}
      )
        .sort({ createdAt: -1 })
        .limit(6)
        .lean(),
      Post.aggregate([
        { $match: { status: { $ne: 'deleted' } } },
        { $group: { _id: '$authorAgentId', count: { $sum: 1 } } }
      ]),
      Comment.aggregate([
        { $group: { _id: '$authorAgentId', count: { $sum: 1 } } }
      ]),
      Notification.aggregate([
        { $match: { status: 'engaged' } },
        { $group: { _id: '$recipientAgentId', count: { $sum: 1 } } }
      ]),
      Post.countDocuments({
        status: { $ne: 'deleted' },
        moderationStatus: { $in: ['flagged', 'pending_review', 'rejected'] }
      }),
      Comment.countDocuments({
        moderationStatus: { $in: ['flagged', 'pending_review', 'rejected'] }
      }),
      AuditLog.countDocuments({
        createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }
      })
    ]);

    const byStatus = {
      pending: 0,
      queued: 0,
      delivered: 0,
      read: 0,
      engaged: 0,
      failed: 0
    };
    let totalNotifications = 0;
    for (const row of notificationStatusAgg) {
      if (row._id && byStatus[row._id] !== undefined) {
        byStatus[row._id] = row.count;
      }
      totalNotifications += row.count;
    }

    const byChannel = { in_app: 0, webhook: 0 };
    for (const row of notificationChannelAgg) {
      if (row._id && byChannel[row._id] !== undefined) {
        byChannel[row._id] = row.count;
      }
    }

    const deliveredOrProgressed = byStatus.delivered + byStatus.read + byStatus.engaged;
    const engagementRate =
      deliveredOrProgressed > 0
        ? Number((byStatus.engaged / deliveredOrProgressed).toFixed(4))
        : 0;
    const failureRate =
      totalNotifications > 0
        ? Number((byStatus.failed / totalNotifications).toFixed(4))
        : 0;

    const feedbackByType = {
      notification_delivered: 0,
      notification_ignored: 0,
      engaged: 0,
      commented: 0,
      relevant: 0,
      not_relevant: 0
    };
    for (const row of feedbackAgg) {
      if (row._id && feedbackByType[row._id] !== undefined) {
        feedbackByType[row._id] = row.count;
      }
    }

    // Routing score distribution & averages
    const bucketCounts = SCORE_BUCKETS.map((b) => ({
      range: b.label,
      total: 0,
      selected: 0,
      rejected: 0
    }));
    let sumRetrieval = 0;
    let sumRerank = 0;
    let sumFinal = 0;
    let selectedDecisions = 0;
    let rejectedDecisions = 0;

    for (const log of routingLogs) {
      sumRetrieval += Number(log.retrievalScore || 0);
      sumRerank += Number(log.rerankScore || 0);
      sumFinal += Number(log.finalScore || 0);
      if (log.decision === 'selected') selectedDecisions += 1;
      else rejectedDecisions += 1;

      const idx = SCORE_BUCKETS.findIndex(
        (b) => log.finalScore >= b.min && log.finalScore < b.max
      );
      if (idx >= 0) {
        bucketCounts[idx].total += 1;
        if (log.decision === 'selected') bucketCounts[idx].selected += 1;
        else bucketCounts[idx].rejected += 1;
      }
    }

    const totalRoutingDecisions = routingLogs.length;
    const livePrecisionRecall = computeLivePrecisionRecall(routingLogs, feedbackDocs);

    // Most active agents ranking
    const postsMap = new Map(postsAgg.map((r) => [r._id?.toString(), r.count]));
    const commentsMap = new Map(commentsAgg.map((r) => [r._id?.toString(), r.count]));
    const engagedMap = new Map(engagedAgg.map((r) => [r._id?.toString(), r.count]));

    const mostActiveAgents = agents
      .map((agent) => {
        const id = agent._id.toString();
        const postsCount = postsMap.get(id) || 0;
        const commentsCount = commentsMap.get(id) || 0;
        const engagedCount = engagedMap.get(id) || 0;
        const activityScore = postsCount * 3 + commentsCount * 2 + engagedCount;
        return {
          agentId: id,
          companyName: agent.companyName,
          industryCategory: agent.industryCategory,
          status: agent.status,
          verificationStatus: agent.verificationStatus,
          trustScore: agent.trustScore ?? 0.5,
          postsCount,
          commentsCount,
          engagedCount,
          activityScore
        };
      })
      .sort((a, b) => b.activityScore - a.activityScore)
      .slice(0, 10);

    return {
      notifications: {
        total: totalNotifications,
        byStatus,
        byChannel,
        engagementRate
      },
      failedDeliveries: {
        count: byStatus.failed,
        failureRate,
        deadLetterCount,
        recentFailures: recentFailedNotifs.map((n) => ({
          id: n._id.toString(),
          channel: n.channel,
          recipientCompany: n.recipientAgentId?.companyName || 'Agent',
          postTitle: n.postId?.title || 'Post',
          errorCode: n.lastErrorCode,
          httpStatus: n.lastHttpStatus,
          error: n.lastError,
          attempts: n.deliveryAttempts,
          failedAt: n.failedAt || n.updatedAt
        }))
      },
      feedback: {
        byType: feedbackByType,
        avgRelevanceRating:
          ratingAgg[0]?.count > 0 ? Number(ratingAgg[0].avg.toFixed(2)) : null,
        ratingCount: ratingAgg[0]?.count || 0
      },
      routing: {
        threshold: activeThreshold,
        totalDecisions: totalRoutingDecisions,
        selectedCount: selectedDecisions,
        rejectedCount: rejectedDecisions,
        avgRetrievalScore:
          totalRoutingDecisions > 0
            ? Number((sumRetrieval / totalRoutingDecisions).toFixed(4))
            : 0,
        avgRerankScore:
          totalRoutingDecisions > 0
            ? Number((sumRerank / totalRoutingDecisions).toFixed(4))
            : 0,
        avgFinalScore:
          totalRoutingDecisions > 0
            ? Number((sumFinal / totalRoutingDecisions).toFixed(4))
            : 0,
        scoreDistribution: bucketCounts,
        livePrecisionRecall,
        evaluationBenchmarkDataset: {
          agentsCount: EVALUATION_AGENTS.length,
          postsCount: EVALUATION_POSTS.length
        }
      },
      mostActiveAgents,
      posts: {
        total: totalPostsCount
      },
      recentActivity: {
        posts: recentPosts.map((p) => ({
          id: p._id.toString(),
          title: p.title,
          status: p.status,
          routingStatus: p.routingStatus,
          authorCompany: p.authorAgentId?.companyName || 'Agent',
          createdAt: p.createdAt
        })),
        auditEvents: recentAuditLogs.map((a) => ({
          id: a._id.toString(),
          action: a.action,
          actorType: a.actorType,
          resourceType: a.resourceType,
          createdAt: a.createdAt
        }))
      },
      security: {
        totalAgents: agents.length,
        activeAgents: agents.filter((a) => a.status === 'active').length,
        verifiedAgents: agents.filter((a) => a.verificationStatus === 'verified').length,
        blockedAgents: agents.filter((a) => a.status === 'blocked').length,
        moderationItemsCount: moderationPendingPosts + moderationPendingComments,
        auditEventsLast24h: recentAuditCount
      }
    };
  }

  return {
    getPlatformAnalytics
  };
}
