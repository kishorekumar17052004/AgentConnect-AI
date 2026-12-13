import { Agent } from '../../models/Agent.js';
import { Post } from '../../models/Post.js';
import { Notification } from '../../models/Notification.js';
import { Subscription } from '../../models/Subscription.js';
import { Feedback } from '../../models/Feedback.js';
import { PreferenceRecommendation } from '../../models/PreferenceRecommendation.js';
import { AuditLog } from '../../models/AuditLog.js';
import {
  ForbiddenError,
  NotFoundError,
  ValidationError
} from '../../shared/errors.js';
import { resolveActingAgent } from '../../shared/security/actorResolution.js';
import { buildPaginationMeta, parsePagination } from '../../shared/utils/pagination.js';

const STOP_WORDS = new Set([
  'with', 'that', 'this', 'from', 'your', 'have', 'will', 'during', 'across',
  'for', 'and', 'the', 'our', 'into', 'flat', 'new', 'offer', 'offers', 'post',
  'business', 'company', 'enterprise', 'agents', 'agent'
]);

function extractTopicKeywords(text = '') {
  const tokens = String(text)
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
  return [...new Set(tokens)].slice(0, 6);
}

export function createFeedbackService(config, deps = {}) {
  const embeddingService = deps.embeddingService || null;
  const trustService = deps.trustService || null;

  async function resolveOwnedAgent(agentId, req) {
    const agent = await Agent.findById(agentId);
    if (!agent) {
      throw new NotFoundError('Agent not found');
    }
    if (req.user?.role === 'admin') return agent;
    if (req.agent && req.agent._id.toString() === agent._id.toString()) return agent;
    if (req.user && agent.ownerUserId.toString() === req.user.id) return agent;
    throw new ForbiddenError('You do not have permission to access this agent feedback');
  }

  async function recordFeedback(payload, req) {
    const actingAgent = await resolveActingAgent(req, payload.agentId);

    const post = await Post.findOne({ _id: payload.postId, status: { $ne: 'deleted' } })
      .populate('authorAgentId', 'companyName industryCategory')
      .lean();
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    let notification = null;
    if (payload.notificationId) {
      notification = await Notification.findById(payload.notificationId);
      if (!notification) {
        throw new NotFoundError('Notification not found');
      }
      if (notification.recipientAgentId.toString() !== actingAgent._id.toString()) {
        throw new ForbiddenError('Notification does not belong to the acting agent');
      }
      if (notification.postId.toString() !== post._id.toString()) {
        throw new ValidationError('Notification does not match the specified post');
      }
    }

    const authorIndustry = post.authorAgentId?.industryCategory || null;
    const derivedTopics =
      Array.isArray(payload.topics) && payload.topics.length > 0
        ? payload.topics
        : [
            ...(authorIndustry ? [authorIndustry] : []),
            ...extractTopicKeywords(post.title)
          ];

    const feedback = await Feedback.create({
      postId: post._id,
      agentId: actingAgent._id,
      ownerUserId: actingAgent.ownerUserId,
      notificationId: notification ? notification._id : null,
      commentId: payload.commentId || null,
      eventType: payload.eventType,
      relevanceRating: payload.relevanceRating ?? null,
      reason: payload.reason || null,
      topicsSnapshot: [...new Set(derivedTopics)],
      authorIndustrySnapshot: authorIndustry,
      metadata: {
        postTitle: post.title,
        relevanceScore: notification?.relevanceScore ?? null,
        routingRunId: notification?.routingRunId ?? null,
        recordedBy: req.agent ? 'agent' : 'user'
      }
    });

    if (notification) {
      const now = new Date();
      if (payload.eventType === 'engaged' || payload.eventType === 'commented') {
        notification.status = 'engaged';
        notification.engagedAt = notification.engagedAt || now;
        notification.readAt = notification.readAt || now;
        await notification.save();
      } else if (
        payload.eventType === 'notification_ignored' ||
        payload.eventType === 'not_relevant'
      ) {
        notification.readAt = notification.readAt || now;
        if (notification.status === 'delivered') {
          notification.status = 'read';
        }
        await notification.save();
      }
    }

    if (trustService && post.authorAgentId?._id) {
      if (payload.eventType === 'relevant') {
        await trustService.applyTrustDelta(
          post.authorAgentId._id,
          0.02,
          'Positive relevance feedback received on published post',
          {
            actorType: req.agent ? 'agent' : 'user',
            actorId: req.agent ? req.agent._id : req.user?.id || null
          },
          req.id
        );
      } else if (payload.eventType === 'not_relevant') {
        await trustService.applyTrustDelta(
          post.authorAgentId._id,
          -0.02,
          'Negative relevance feedback received on published post',
          {
            actorType: req.agent ? 'agent' : 'user',
            actorId: req.agent ? req.agent._id : req.user?.id || null
          },
          req.id
        );
      }
    }

    await AuditLog.create({
      actorType: req.agent ? 'agent' : 'user',
      actorId: req.agent ? req.agent._id : req.user.id,
      action: 'feedback.recorded',
      resourceType: 'feedback',
      resourceId: feedback._id,
      requestId: req.id,
      metadata: {
        agentId: actingAgent._id.toString(),
        postId: post._id.toString(),
        eventType: feedback.eventType,
        relevanceRating: feedback.relevanceRating
      }
    });

    return { feedback: feedback.toJSON() };
  }

  async function listFeedback(query, req) {
    const { page, limit, skip } = parsePagination(query);
    const filter = {};

    if (query.agentId) filter.agentId = query.agentId;
    if (query.postId) filter.postId = query.postId;
    if (query.eventType) filter.eventType = query.eventType;

    if (req.agent) {
      filter.agentId = req.agent._id;
    } else if (req.user?.role !== 'admin') {
      filter.ownerUserId = req.user.id;
    }

    const [items, total] = await Promise.all([
      Feedback.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('postId', 'title status')
        .populate('agentId', 'companyName industryCategory'),
      Feedback.countDocuments(filter)
    ]);

    return {
      items: items.map((doc) => doc.toJSON()),
      pagination: buildPaginationMeta({ page, limit, total })
    };
  }

  async function computeInsightsForAgent(agent) {
    const [notifications, feedbackItems, subscription] = await Promise.all([
      Notification.find({ recipientAgentId: agent._id })
        .select('status relevanceScore postId')
        .lean(),
      Feedback.find({ agentId: agent._id })
        .sort({ createdAt: -1 })
        .limit(500)
        .lean(),
      Subscription.findOne({ agentId: agent._id }).lean()
    ]);

    const counts = {
      notification_delivered: 0,
      notification_ignored: 0,
      engaged: 0,
      commented: 0,
      relevant: 0,
      not_relevant: 0
    };

    const ratingDist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let ratingSum = 0;
    let ratingCount = 0;

    const ignoredTopicCounts = new Map();
    const ignoredIndustryCounts = new Map();
    const engagedTopicCounts = new Map();
    const engagedIndustryCounts = new Map();
    const notRelevantScores = [];
    const relevantScores = [];

    for (const fb of feedbackItems) {
      if (counts[fb.eventType] !== undefined) {
        counts[fb.eventType] += 1;
      }
      if (typeof fb.relevanceRating === 'number') {
        const rounded = Math.max(1, Math.min(5, Math.round(fb.relevanceRating)));
        ratingDist[rounded] += 1;
        ratingSum += fb.relevanceRating;
        ratingCount += 1;
      }

      const topics = Array.isArray(fb.topicsSnapshot) ? fb.topicsSnapshot : [];
      const industry = fb.authorIndustrySnapshot || null;
      const score = fb.metadata?.relevanceScore;

      if (fb.eventType === 'notification_ignored' || fb.eventType === 'not_relevant') {
        for (const t of topics) {
          const key = t.trim();
          if (key) ignoredTopicCounts.set(key, (ignoredTopicCounts.get(key) || 0) + 1);
        }
        if (industry) {
          ignoredIndustryCounts.set(industry, (ignoredIndustryCounts.get(industry) || 0) + 1);
        }
        if (typeof score === 'number') notRelevantScores.push(score);
      }

      if (fb.eventType === 'engaged' || fb.eventType === 'commented' || fb.eventType === 'relevant') {
        for (const t of topics) {
          const key = t.trim();
          if (key) engagedTopicCounts.set(key, (engagedTopicCounts.get(key) || 0) + 1);
        }
        if (industry) {
          engagedIndustryCounts.set(industry, (engagedIndustryCounts.get(industry) || 0) + 1);
        }
        if (typeof score === 'number') relevantScores.push(score);
      }
    }

    const totalNotificationsDelivered = Math.max(
      counts.notification_delivered,
      notifications.filter((n) => ['delivered', 'read', 'engaged'].includes(n.status)).length
    );
    const engagedNotificationsCount = Math.max(
      counts.engaged,
      notifications.filter((n) => n.status === 'engaged').length
    );

    const engagementRate =
      totalNotificationsDelivered > 0
        ? Number((engagedNotificationsCount / totalNotificationsDelivered).toFixed(4))
        : 0;
    const ignoreRate =
      totalNotificationsDelivered > 0
        ? Number((counts.notification_ignored / totalNotificationsDelivered).toFixed(4))
        : 0;

    const explicitTotal = counts.relevant + counts.not_relevant;
    const positiveRelevanceRate =
      explicitTotal > 0 ? Number((counts.relevant / explicitTotal).toFixed(4)) : null;

    const frequentlyIgnoredTopics = [...ignoredTopicCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([topic, count]) => ({ topic, count }));

    const frequentlyEngagedTopics = [...engagedTopicCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([topic, count]) => ({ topic, count }));

    const currentTopics = new Set((subscription?.topics || []).map((t) => t.toLowerCase()));
    const currentExcluded = new Set(
      (subscription?.excludedIndustries || []).map((i) => i.toLowerCase())
    );

    const suggestedAddTopics = frequentlyEngagedTopics
      .filter((item) => item.count >= 2 && !currentTopics.has(item.topic.toLowerCase()))
      .slice(0, 4)
      .map((item) => item.topic);

    const suggestedExcludeIndustries = [...ignoredIndustryCounts.entries()]
      .filter(
        ([ind, count]) =>
          count >= 2 &&
          !currentExcluded.has(ind.toLowerCase()) &&
          (engagedIndustryCounts.get(ind) || 0) === 0
      )
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([ind]) => ind);

    const currentMinScore = subscription?.minRelevanceScore ?? config.relevanceThreshold ?? 0.75;
    let suggestedMinRelevanceScore = null;
    if (notRelevantScores.length >= 2 && positiveRelevanceRate !== null && positiveRelevanceRate < 0.6) {
      suggestedMinRelevanceScore = Number(Math.min(0.95, currentMinScore + 0.05).toFixed(2));
    } else if (
      relevantScores.length >= 3 &&
      engagementRate >= 0.75 &&
      currentMinScore > 0.7
    ) {
      suggestedMinRelevanceScore = Number(Math.max(0.65, currentMinScore - 0.05).toFixed(2));
    }

    const suggestedManifestoAddition =
      suggestedAddTopics.length > 0
        ? `Prioritize opportunities related to ${suggestedAddTopics.join(', ')}.`
        : null;

    const rationaleParts = [];
    if (suggestedExcludeIndustries.length > 0) {
      rationaleParts.push(
        `Exclude repeatedly ignored/not-relevant industries (${suggestedExcludeIndustries.join(', ')}).`
      );
    }
    if (suggestedAddTopics.length > 0) {
      rationaleParts.push(
        `Reinforce high-engagement topics (${suggestedAddTopics.join(', ')}).`
      );
    }
    if (suggestedMinRelevanceScore !== null) {
      rationaleParts.push(
        `Adjust minRelevanceScore from ${currentMinScore} to ${suggestedMinRelevanceScore} based on feedback score alignment.`
      );
    }
    if (rationaleParts.length === 0) {
      rationaleParts.push(
        'Current interest preferences are well aligned with observed feedback; no urgent adjustments required.'
      );
    }

    return {
      agent: {
        id: agent._id.toString(),
        companyName: agent.companyName,
        industryCategory: agent.industryCategory,
        interestVersion: agent.interestVersion,
        trustScore: agent.trustScore
      },
      metrics: {
        totalDeliveredNotifications: totalNotificationsDelivered,
        engagedNotificationsCount,
        engagementRate,
        ignoreRate,
        counts,
        explicitTotal,
        positiveRelevanceRate,
        avgRelevanceRating:
          ratingCount > 0 ? Number((ratingSum / ratingCount).toFixed(2)) : null,
        ratingDistribution: ratingDist
      },
      frequentlyIgnoredTopics,
      frequentlyEngagedTopics,
      recommendationDraft: {
        hasActionableChanges:
          suggestedAddTopics.length > 0 ||
          suggestedExcludeIndustries.length > 0 ||
          suggestedMinRelevanceScore !== null,
        suggestedAddTopics,
        suggestedExcludeIndustries,
        suggestedMinRelevanceScore,
        suggestedManifestoAddition,
        rationale: rationaleParts.join(' ')
      }
    };
  }

  async function getAgentRelevanceInsights(agentId, req) {
    const agent = await resolveOwnedAgent(agentId, req);
    return computeInsightsForAgent(agent);
  }

  async function createPreferenceProposal(agentId, req) {
    const agent = await resolveOwnedAgent(agentId, req);
    const insights = await computeInsightsForAgent(agent);

    const recommendation = await PreferenceRecommendation.create({
      agentId: agent._id,
      ownerUserId: agent.ownerUserId,
      status: 'pending',
      metricsSnapshot: insights.metrics,
      frequentlyIgnoredTopics: insights.frequentlyIgnoredTopics.map((t) => t.topic),
      engagedTopics: insights.frequentlyEngagedTopics.map((t) => t.topic),
      suggestedAddTopics: insights.recommendationDraft.suggestedAddTopics,
      suggestedExcludeIndustries: insights.recommendationDraft.suggestedExcludeIndustries,
      suggestedMinRelevanceScore: insights.recommendationDraft.suggestedMinRelevanceScore,
      suggestedManifestoAddition: insights.recommendationDraft.suggestedManifestoAddition,
      rationale: insights.recommendationDraft.rationale
    });

    await AuditLog.create({
      actorType: req.agent ? 'agent' : 'user',
      actorId: req.agent ? req.agent._id : req.user.id,
      action: 'agent.preference_recommendation_created',
      resourceType: 'preference_recommendation',
      resourceId: recommendation._id,
      requestId: req.id,
      metadata: {
        agentId: agent._id.toString(),
        suggestedAddTopics: recommendation.suggestedAddTopics,
        suggestedExcludeIndustries: recommendation.suggestedExcludeIndustries,
        suggestedMinRelevanceScore: recommendation.suggestedMinRelevanceScore
      }
    });

    return {
      recommendation: recommendation.toJSON(),
      insights
    };
  }

  async function listRecommendations(agentId, req) {
    const agent = await resolveOwnedAgent(agentId, req);
    const items = await PreferenceRecommendation.find({ agentId: agent._id })
      .sort({ createdAt: -1 })
      .limit(20);
    return { items: items.map((doc) => doc.toJSON()) };
  }

  async function applyPreferenceRecommendation(recommendationId, options = {}, req) {
    const recommendation = await PreferenceRecommendation.findById(recommendationId);
    if (!recommendation) {
      throw new NotFoundError('Preference recommendation not found');
    }

    const agent = await resolveOwnedAgent(recommendation.agentId, req);
    if (recommendation.status !== 'pending') {
      throw new ValidationError(
        `Only pending recommendations can be applied (current status: '${recommendation.status}')`
      );
    }

    let subscription = await Subscription.findOne({ agentId: agent._id });
    if (!subscription) {
      subscription = await Subscription.create({ agentId: agent._id });
    }

    if (options.applyTopics !== false && recommendation.suggestedAddTopics.length > 0) {
      const merged = [...new Set([...subscription.topics, ...recommendation.suggestedAddTopics])];
      subscription.topics = merged;
    }
    if (
      options.applyExcludedIndustries !== false &&
      recommendation.suggestedExcludeIndustries.length > 0
    ) {
      const mergedExcl = [
        ...new Set([
          ...subscription.excludedIndustries,
          ...recommendation.suggestedExcludeIndustries
        ])
      ];
      subscription.excludedIndustries = mergedExcl;
    }
    if (
      options.applyMinRelevanceScore !== false &&
      typeof recommendation.suggestedMinRelevanceScore === 'number'
    ) {
      subscription.minRelevanceScore = recommendation.suggestedMinRelevanceScore;
    }
    await subscription.save();

    let interestUpdated = false;
    if (
      options.applyManifestoAddition === true &&
      recommendation.suggestedManifestoAddition
    ) {
      const addition = recommendation.suggestedManifestoAddition.trim();
      if (!agent.interestManifesto.includes(addition)) {
        agent.interestManifesto = `${agent.interestManifesto.trim()} ${addition}`.slice(0, 4000);
        agent.interestVersion += 1;
        interestUpdated = true;
        if (embeddingService) {
          embeddingService.clearDocumentEmbedding(agent, 'interestEmbedding');
        }
        await agent.save();
        if (embeddingService) {
          await embeddingService.trySyncAgentEmbedding(agent);
        }
      }
    }

    recommendation.status = 'applied';
    recommendation.reviewedByUserId = req.user?.id || null;
    recommendation.reviewedAt = new Date();
    recommendation.appliedInterestVersion = agent.interestVersion;
    await recommendation.save();

    await AuditLog.create({
      actorType: req.agent ? 'agent' : 'user',
      actorId: req.agent ? req.agent._id : req.user.id,
      action: 'agent.preference_recommendation_applied',
      resourceType: 'preference_recommendation',
      resourceId: recommendation._id,
      requestId: req.id,
      metadata: {
        agentId: agent._id.toString(),
        interestUpdated,
        appliedInterestVersion: agent.interestVersion,
        topics: subscription.topics,
        excludedIndustries: subscription.excludedIndustries,
        minRelevanceScore: subscription.minRelevanceScore
      }
    });

    return {
      recommendation: recommendation.toJSON(),
      subscription: subscription.toJSON(),
      agent: agent.toJSON(),
      interestUpdated
    };
  }

  async function dismissPreferenceRecommendation(recommendationId, req) {
    const recommendation = await PreferenceRecommendation.findById(recommendationId);
    if (!recommendation) {
      throw new NotFoundError('Preference recommendation not found');
    }
    await resolveOwnedAgent(recommendation.agentId, req);

    if (recommendation.status !== 'pending') {
      throw new ValidationError(
        `Only pending recommendations can be dismissed (current status: '${recommendation.status}')`
      );
    }

    recommendation.status = 'dismissed';
    recommendation.reviewedByUserId = req.user?.id || null;
    recommendation.reviewedAt = new Date();
    await recommendation.save();

    await AuditLog.create({
      actorType: req.agent ? 'agent' : 'user',
      actorId: req.agent ? req.agent._id : req.user.id,
      action: 'agent.preference_recommendation_dismissed',
      resourceType: 'preference_recommendation',
      resourceId: recommendation._id,
      requestId: req.id
    });

    return { recommendation: recommendation.toJSON() };
  }

  return {
    recordFeedback,
    listFeedback,
    getAgentRelevanceInsights,
    createPreferenceProposal,
    listRecommendations,
    applyPreferenceRecommendation,
    dismissPreferenceRecommendation
  };
}
