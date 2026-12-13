import { Agent } from '../../models/Agent.js';
import { Subscription } from '../../models/Subscription.js';
import { Post } from '../../models/Post.js';
import { Notification } from '../../models/Notification.js';
import { DeadLetterRecord } from '../../models/DeadLetterRecord.js';
import { AuditLog } from '../../models/AuditLog.js';
import { Feedback } from '../../models/Feedback.js';
import {
  ForbiddenError,
  NotFoundError,
  ValidationError
} from '../../shared/errors.js';
import { buildPaginationMeta, parsePagination } from '../../shared/utils/pagination.js';
import { NOTIFICATION_QUEUE_NAME } from './notificationQueue.js';

export function createNotificationService(config, deps = {}) {
  const queue = deps.queue;
  const webhookDeliveryService = deps.webhookDeliveryService;
  const socketServer = deps.socketServer || null;
  const socketEventPublisher = deps.socketEventPublisher || null;
  const logger = deps.logger || null;

  async function emitRealtimeEvent(userId, event, data) {
    if (!userId || !event) return;
    const targetUserId = userId.toString();
    if (socketServer) {
      socketServer.emitToUser(targetUserId, event, data);
    }
    if (socketEventPublisher) {
      await socketEventPublisher({ userId: targetUserId, event, data }).catch((err) => {
        if (logger) {
          logger.warn({ event, error: err?.message }, 'Failed to publish realtime socket event');
        }
      });
    }
  }

  async function recordImplicitFeedback(notification, eventType) {
    try {
      const [post, authorAgent] = await Promise.all([
        Post.findById(notification.postId).select('title').lean(),
        Agent.findById(notification.authorAgentId).select('industryCategory').lean()
      ]);
      await Feedback.updateOne(
        { notificationId: notification._id, eventType },
        {
          $setOnInsert: {
            postId: notification.postId,
            agentId: notification.recipientAgentId,
            ownerUserId: notification.recipientOwnerUserId,
            notificationId: notification._id,
            eventType,
            authorIndustrySnapshot: authorAgent?.industryCategory || null,
            metadata: {
              channel: notification.channel,
              routingRunId: notification.routingRunId,
              relevanceScore: notification.relevanceScore,
              postTitle: post?.title || null
            }
          }
        },
        { upsert: true }
      );
    } catch {
      // Best-effort feedback telemetry
    }
  }

  async function computeUnreadStats(ownerUserId, isAdmin = false) {
    const baseFilter = isAdmin ? {} : { recipientOwnerUserId: ownerUserId };
    const [unreadCount, failedCount] = await Promise.all([
      Notification.countDocuments({
        ...baseFilter,
        readAt: null,
        status: { $in: ['pending', 'queued', 'delivered'] }
      }),
      Notification.countDocuments({
        ...baseFilter,
        status: 'failed'
      })
    ]);
    return { unreadCount, failedCount };
  }

  async function emitUnreadCount(ownerUserId) {
    if ((!socketServer && !socketEventPublisher) || !ownerUserId) return;
    const stats = await computeUnreadStats(ownerUserId, false);
    await emitRealtimeEvent(ownerUserId, 'notification:unread_count', stats);
  }

  async function populateNotification(doc) {
    if (!doc) return null;
    await doc.populate([
      { path: 'postId', select: 'title status routingVersion expiresAt' },
      { path: 'authorAgentId', select: 'companyName industryCategory' },
      { path: 'recipientAgentId', select: 'companyName industryCategory status' }
    ]);
    return doc.toJSON();
  }

  async function processNotificationJob(job) {
    const { notificationId } = job.data || {};
    const notification = await Notification.findById(notificationId);
    if (!notification) {
      return { skipped: true, reason: 'notification_not_found' };
    }

    if (notification.channel === 'in_app') {
      notification.deliveryAttempts += 1;
      notification.status = 'delivered';
      notification.deliveredAt = notification.deliveredAt || new Date();
      notification.lastError = null;
      notification.lastErrorCode = null;
      await notification.save();
      await recordImplicitFeedback(notification, 'notification_delivered');

      if (socketServer || socketEventPublisher) {
        const serialized = await populateNotification(notification);
        await emitRealtimeEvent(
          notification.recipientOwnerUserId,
          'notification:new',
          { notification: serialized }
        );
        await emitUnreadCount(notification.recipientOwnerUserId);
      }
      return { delivered: true, channel: 'in_app' };
    }

    if (notification.channel === 'webhook') {
      if (!webhookDeliveryService) {
        const err = new Error('Webhook delivery service is not configured');
        err.code = 'WEBHOOK_SERVICE_UNCONFIGURED';
        err.unrecoverable = true;
        throw err;
      }

      const [agent, post] = await Promise.all([
        Agent.findById(notification.recipientAgentId).select('+webhookSecretEncrypted'),
        Post.findById(notification.postId)
      ]);

      if (!agent || !post) {
        const err = new Error('Target agent or post no longer exists');
        err.code = 'WEBHOOK_TARGET_MISSING';
        err.unrecoverable = true;
        throw err;
      }

      notification.deliveryAttempts += 1;
      await notification.save();

      try {
        const result = await webhookDeliveryService.deliverWebhook({
          notification,
          agent,
          post
        });
        notification.status = 'delivered';
        notification.deliveredAt = result.deliveredAt || new Date();
        notification.lastError = null;
        notification.lastErrorCode = null;
        notification.lastHttpStatus = result.httpStatus ?? null;
        notification.failedAt = null;
        await notification.save();
        await recordImplicitFeedback(notification, 'notification_delivered');

        await DeadLetterRecord.updateMany(
          { notificationId: notification._id, status: { $ne: 'resolved' } },
          { $set: { status: 'resolved', resolvedAt: new Date() } }
        );

        if (socketServer || socketEventPublisher) {
          const serialized = await populateNotification(notification);
          await emitRealtimeEvent(
            notification.recipientOwnerUserId,
            'notification:updated',
            { notification: serialized }
          );
          await emitUnreadCount(notification.recipientOwnerUserId);
        }
        return { delivered: true, channel: 'webhook', httpStatus: result.httpStatus };
      } catch (err) {
        notification.lastError = err.message;
        notification.lastErrorCode = err.code || 'WEBHOOK_DELIVERY_FAILED';
        notification.lastHttpStatus = err.httpStatus ?? null;
        await notification.save();
        throw err;
      }
    }

    return { skipped: true, reason: 'unknown_channel' };
  }

  async function handleExhaustedFailure(job, err) {
    const notificationId = job?.data?.notificationId;
    if (!notificationId) return;

    const notification = await Notification.findById(notificationId);
    if (!notification) return;

    notification.status = 'failed';
    notification.failedAt = new Date();
    notification.lastError = err?.message || 'Notification delivery failed';
    notification.lastErrorCode = err?.code || 'DELIVERY_FAILED';
    notification.lastHttpStatus = err?.httpStatus ?? notification.lastHttpStatus ?? null;
    await notification.save();

    await DeadLetterRecord.create({
      queueName: NOTIFICATION_QUEUE_NAME,
      jobId: String(job.id || `notif-${notificationId}`),
      jobName: String(job.name || 'deliver-notification'),
      notificationId: notification._id,
      postId: notification.postId,
      recipientAgentId: notification.recipientAgentId,
      recipientOwnerUserId: notification.recipientOwnerUserId,
      channel: notification.channel,
      attemptsMade: job.attemptsMade || notification.deliveryAttempts || 1,
      errorCode: notification.lastErrorCode,
      errorMessage: notification.lastError,
      httpStatus: notification.lastHttpStatus,
      payloadSnapshot: {
        notificationId: notification._id.toString(),
        postId: notification.postId.toString(),
        recipientAgentId: notification.recipientAgentId.toString(),
        channel: notification.channel,
        routingRunId: notification.routingRunId
      },
      status: 'dead_lettered',
      failedAt: new Date()
    });

    if (logger) {
      logger.warn(
        {
          notificationId: notification._id.toString(),
          channel: notification.channel,
          code: notification.lastErrorCode,
          attempts: notification.deliveryAttempts
        },
        'Notification moved to dead-letter records after delivery failure'
      );
    }

    if (socketServer || socketEventPublisher) {
      const serialized = await populateNotification(notification);
      await emitRealtimeEvent(
        notification.recipientOwnerUserId,
        'notification:updated',
        { notification: serialized }
      );
      await emitUnreadCount(notification.recipientOwnerUserId);
    }
  }

  if (queue && !deps.skipWorkerStart) {
    queue.onJobFailed(handleExhaustedFailure);
    queue.startWorker(processNotificationJob);
  } else if (queue) {
    queue.onJobFailed(handleExhaustedFailure);
  }

  async function dispatchRoutingNotifications({ post, selectedRecipients, routingRunId }) {
    if (!Array.isArray(selectedRecipients) || selectedRecipients.length === 0) {
      return { createdCount: 0, deduplicatedCount: 0, notifications: [] };
    }

    const authorAgentId = post.authorAgentId.toString();
    const recipientIds = selectedRecipients
      .map((r) => r.candidateAgentId.toString())
      .filter((id) => id !== authorAgentId);

    const [agents, subs] = await Promise.all([
      Agent.find({ _id: { $in: recipientIds } })
        .select('_id ownerUserId companyName webhookUrl status verificationStatus')
        .lean(),
      Subscription.find({ agentId: { $in: recipientIds } }).lean()
    ]);

    const agentMap = new Map(agents.map((a) => [a._id.toString(), a]));
    const subMap = new Map(subs.map((s) => [s.agentId.toString(), s]));

    let createdCount = 0;
    let deduplicatedCount = 0;
    const notifications = [];
    const maxAttempts = (config.webhookMaxRetries ?? 3) + 1;

    for (const recipient of selectedRecipients) {
      const agentId = recipient.candidateAgentId.toString();
      if (agentId === authorAgentId) continue;

      const agent = agentMap.get(agentId);
      if (!agent || agent.status !== 'active' || agent.verificationStatus !== 'verified') continue;

      const sub = subMap.get(agentId) || null;
      const channels = [];
      if (!sub || sub.notificationsEnabled !== false) {
        channels.push('in_app');
      }
      if (sub?.webhookEnabled === true && Boolean(agent.webhookUrl)) {
        channels.push('webhook');
      }

      for (const channel of channels) {
        let notification;
        try {
          notification = await Notification.create({
            postId: post._id,
            authorAgentId: post.authorAgentId,
            recipientAgentId: agent._id,
            recipientOwnerUserId: agent.ownerUserId,
            routingRunId,
            routingVersion: post.routingVersion || 1,
            channel,
            status: 'pending',
            relevanceScore: recipient.finalScore ?? null,
            explanation: recipient.explanation || null,
            maxAttempts: channel === 'webhook' ? maxAttempts : 1
          });
        } catch (err) {
          if (err?.code === 11000) {
            deduplicatedCount += 1;
            continue;
          }
          throw err;
        }

        createdCount += 1;

        if (queue) {
          try {
            await queue.enqueue(
              'deliver-notification',
              {
                notificationId: notification._id.toString(),
                channel
              },
              {
                jobId: `notif-${notification._id.toString()}`,
                ...(channel === 'in_app' ? { attempts: 1 } : {})
              }
            );
            notification.status = 'queued';
            notification.queuedAt = new Date();
            await notification.save();
          } catch (enqueueErr) {
            notification.status = 'failed';
            notification.failedAt = new Date();
            notification.lastError = enqueueErr?.message || 'Queue enqueue failed';
            notification.lastErrorCode = enqueueErr?.code || 'QUEUE_UNAVAILABLE';
            await notification.save();
            throw enqueueErr;
          }
        }

        notifications.push(notification.toJSON());
      }
    }

    return { createdCount, deduplicatedCount, notifications };
  }

  function assertNotificationAccess(notification, req) {
    if (req.user?.role === 'admin') return;
    if (
      req.agent &&
      notification.recipientAgentId.toString() === req.agent._id.toString()
    ) {
      return;
    }
    if (
      req.user &&
      notification.recipientOwnerUserId.toString() === req.user.id
    ) {
      return;
    }
    throw new ForbiddenError('You do not have permission to access this notification');
  }

  async function listNotifications(query, req) {
    const { page, limit, skip } = parsePagination(query);
    const filter = {};

    if (req.user?.role !== 'admin') {
      filter.recipientOwnerUserId = req.user.id;
    }
    if (query.status) {
      filter.status = query.status.toLowerCase();
    }
    if (query.channel) {
      filter.channel = query.channel;
    }
    if (query.agentId) {
      filter.recipientAgentId = query.agentId;
    }
    if (query.postId) {
      filter.postId = query.postId;
    }

    const [items, total, unreadStats] = await Promise.all([
      Notification.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('postId', 'title status routingVersion expiresAt')
        .populate('authorAgentId', 'companyName industryCategory')
        .populate('recipientAgentId', 'companyName industryCategory status'),
      Notification.countDocuments(filter),
      computeUnreadStats(req.user.id, req.user.role === 'admin')
    ]);

    return {
      items: items.map((item) => item.toJSON()),
      unreadCount: unreadStats.unreadCount,
      failedCount: unreadStats.failedCount,
      pagination: buildPaginationMeta({ page, limit, total })
    };
  }

  async function getUnreadCount(req) {
    return computeUnreadStats(req.user.id, req.user.role === 'admin');
  }

  async function getNotificationById(notificationId, req) {
    const notification = await Notification.findById(notificationId);
    if (!notification) {
      throw new NotFoundError('Notification not found');
    }
    assertNotificationAccess(notification, req);

    const [serialized, deadLetters] = await Promise.all([
      populateNotification(notification),
      DeadLetterRecord.find({ notificationId: notification._id }).sort({ failedAt: -1 })
    ]);

    return {
      notification: serialized,
      deadLetters: deadLetters.map((d) => d.toJSON())
    };
  }

  async function markAsRead(notificationId, req) {
    const notification = await Notification.findById(notificationId);
    if (!notification) {
      throw new NotFoundError('Notification not found');
    }
    assertNotificationAccess(notification, req);

    if (!notification.readAt) {
      notification.readAt = new Date();
    }
    if (notification.status !== 'engaged') {
      notification.status = 'read';
    }
    await notification.save();

    const serialized = await populateNotification(notification);
    if (socketServer) {
      socketServer.emitToUser(
        notification.recipientOwnerUserId.toString(),
        'notification:updated',
        { notification: serialized }
      );
      await emitUnreadCount(notification.recipientOwnerUserId);
    }

    return { notification: serialized };
  }

  async function markAsEngaged(notificationId, req) {
    const notification = await Notification.findById(notificationId);
    if (!notification) {
      throw new NotFoundError('Notification not found');
    }
    assertNotificationAccess(notification, req);

    const now = new Date();
    notification.status = 'engaged';
    notification.engagedAt = notification.engagedAt || now;
    notification.readAt = notification.readAt || now;
    await notification.save();
    await recordImplicitFeedback(notification, 'engaged');

    const serialized = await populateNotification(notification);
    if (socketServer) {
      socketServer.emitToUser(
        notification.recipientOwnerUserId.toString(),
        'notification:updated',
        { notification: serialized }
      );
      await emitUnreadCount(notification.recipientOwnerUserId);
    }

    return { notification: serialized };
  }

  async function markAllAsRead(req) {
    const now = new Date();
    const filter = {
      recipientOwnerUserId: req.user.id,
      readAt: null,
      status: { $in: ['pending', 'queued', 'delivered'] }
    };

    const result = await Notification.updateMany(filter, {
      $set: { status: 'read', readAt: now }
    });

    await emitUnreadCount(req.user.id);
    return { updatedCount: result.modifiedCount || 0 };
  }

  async function retryNotification(notificationId, req) {
    const notification = await Notification.findById(notificationId);
    if (!notification) {
      throw new NotFoundError('Notification not found');
    }
    assertNotificationAccess(notification, req);

    if (notification.status !== 'failed') {
      throw new ValidationError(
        `Only failed notifications can be retried (current status: '${notification.status}')`
      );
    }

    notification.status = 'queued';
    notification.queuedAt = new Date();
    notification.failedAt = null;
    await notification.save();

    await DeadLetterRecord.updateMany(
      { notificationId: notification._id, status: 'dead_lettered' },
      { $set: { status: 'requeued', requeuedAt: new Date() } }
    );

    if (queue) {
      await queue.enqueue(
        'deliver-notification',
        {
          notificationId: notification._id.toString(),
          channel: notification.channel
        },
        {
          jobId: `retry-${notification._id.toString()}-${Date.now()}`
        }
      );
    }

    await AuditLog.create({
      actorType: req.agent ? 'agent' : 'user',
      actorId: req.agent ? req.agent._id : req.user.id,
      action: 'notification.retried',
      resourceType: 'notification',
      resourceId: notification._id,
      requestId: req.id
    });

    const serialized = await populateNotification(notification);
    return { notification: serialized };
  }

  async function listDeadLetters(query, req) {
    const { page, limit, skip } = parsePagination(query);
    const filter = {};
    if (req.user?.role !== 'admin') {
      filter.recipientOwnerUserId = req.user.id;
    }
    if (query.status) {
      filter.status = query.status;
    }

    const [items, total] = await Promise.all([
      DeadLetterRecord.find(filter)
        .sort({ failedAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('recipientAgentId', 'companyName industryCategory')
        .populate('postId', 'title'),
      DeadLetterRecord.countDocuments(filter)
    ]);

    return {
      items: items.map((d) => d.toJSON()),
      pagination: buildPaginationMeta({ page, limit, total })
    };
  }

  return {
    dispatchRoutingNotifications,
    processNotificationJob,
    handleExhaustedFailure,
    listNotifications,
    getUnreadCount,
    getNotificationById,
    markAsRead,
    markAsEngaged,
    markAllAsRead,
    retryNotification,
    listDeadLetters
  };
}
