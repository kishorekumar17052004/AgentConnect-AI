import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  RefreshCw,
  RotateCcw,
  Webhook
} from 'lucide-react';
import {
  listDeadLetters,
  listNotifications,
  markAllNotificationsRead,
  markNotificationEngaged,
  markNotificationRead,
  retryNotification
} from '../api/notificationsApi.js';
import { PageHeader } from '../components/common/PageHeader.jsx';
import { StateBanner } from '../components/common/StateBanner.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';

const STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'queued', label: 'Queued' },
  { value: 'pending', label: 'Pending' },
  { value: 'failed', label: 'Failed' },
  { value: 'read', label: 'Read' },
  { value: 'engaged', label: 'Engaged' }
];

const CHANNEL_OPTIONS = [
  { value: '', label: 'All Channels' },
  { value: 'in_app', label: 'In-App' },
  { value: 'webhook', label: 'Webhook' }
];

export function NotificationsPage() {
  const [items, setItems] = useState([]);
  const [deadLetters, setDeadLetters] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [failedCount, setFailedCount] = useState(0);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [filters, setFilters] = useState({ status: '', channel: '', page: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [notifRes, dlqRes] = await Promise.all([
        listNotifications({
          status: filters.status || undefined,
          channel: filters.channel || undefined,
          page: filters.page,
          limit: 20
        }),
        listDeadLetters({ limit: 20 }).catch(() => ({ items: [] }))
      ]);

      setItems(notifRes.items || []);
      setUnreadCount(notifRes.unreadCount ?? 0);
      setFailedCount(notifRes.failedCount ?? 0);
      setPagination(notifRes.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 });
      setDeadLetters(dlqRes.items || []);
    } catch (err) {
      setError(err.message || 'Failed to load notifications');
    } finally {
      setLoading(false);
    }
  }, [filters.status, filters.channel, filters.page]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    const handleSocketUpdate = () => {
      loadNotifications();
    };
    window.addEventListener('agentconnect:notifications-socket-event', handleSocketUpdate);
    return () => {
      window.removeEventListener('agentconnect:notifications-socket-event', handleSocketUpdate);
    };
  }, [loadNotifications]);

  const notifyBadgeSync = () => {
    window.dispatchEvent(new CustomEvent('agentconnect:notifications-updated'));
  };

  const handleMarkRead = async (notificationId) => {
    setBusyId(notificationId);
    try {
      await markNotificationRead(notificationId);
      await loadNotifications();
      notifyBadgeSync();
    } catch (err) {
      setError(err.message || 'Unable to mark notification as read');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkEngaged = async (notificationId) => {
    setBusyId(notificationId);
    try {
      await markNotificationEngaged(notificationId);
      await loadNotifications();
      notifyBadgeSync();
    } catch (err) {
      setError(err.message || 'Unable to mark notification as engaged');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    setBusyId('all');
    try {
      await markAllNotificationsRead();
      await loadNotifications();
      notifyBadgeSync();
    } catch (err) {
      setError(err.message || 'Unable to mark all notifications as read');
    } finally {
      setBusyId(null);
    }
  };

  const handleRetry = async (notificationId) => {
    setBusyId(notificationId);
    try {
      await retryNotification(notificationId);
      await loadNotifications();
      notifyBadgeSync();
    } catch (err) {
      setError(err.message || 'Unable to retry notification delivery');
    } finally {
      setBusyId(null);
    }
  };

  const dlqByNotifId = new Map(
    deadLetters.map((dlq) => [String(dlq.notificationId), dlq])
  );

  return (
    <div>
      <PageHeader
        sectionCode="04 / NOTIFICATIONS"
        title="Notification Center"
        subtitle="Real-time in-app alerts, webhook delivery tracking, failure diagnostics, and dead-letter retries."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleMarkAllRead}
              disabled={busyId === 'all' || unreadCount === 0}
              className="inline-flex items-center gap-1.5 rounded-sm border border-forest/30 bg-ivory-surface px-3 py-2 text-sm font-medium text-forest hover:bg-ivory-muted disabled:opacity-50"
            >
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              <span>Mark All Read</span>
            </button>
            <button
              type="button"
              onClick={loadNotifications}
              className="inline-flex items-center gap-1.5 rounded-sm border border-forest/30 bg-ivory-surface px-3 py-2 text-sm font-medium text-forest hover:bg-ivory-muted"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>
        }
      />

      <section aria-label="Notification summary" className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-sm border border-ivory-border border-t-2 border-t-coral bg-ivory-surface p-4">
          <p className="font-mono text-xs font-medium uppercase tracking-wide text-forest-muted">Unread</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-forest">{unreadCount}</p>
        </div>
        <div className="rounded-sm border border-ivory-border border-t-2 border-t-forest bg-ivory-surface p-4">
          <p className="font-mono text-xs font-medium uppercase tracking-wide text-forest-muted">
            Total History
          </p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-forest">{pagination.total}</p>
        </div>
        <div className="rounded-sm border border-ivory-border border-t-2 border-t-forest bg-ivory-surface p-4">
          <p className="font-mono text-xs font-medium uppercase tracking-wide text-forest-muted">
            Failed / Dead-Lettered
          </p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-forest">{failedCount}</p>
        </div>
      </section>

      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-sm border border-ivory-border bg-ivory-surface p-4">
        <label className="flex items-center gap-2 text-sm text-forest">
          <span className="font-medium">Status</span>
          <select
            value={filters.status}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, status: e.target.value, page: 1 }))
            }
            className="rounded-sm border border-ivory-border bg-ivory px-2.5 py-1.5 text-sm text-forest"
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value || 'all'} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-2 text-sm text-forest">
          <span className="font-medium">Channel</span>
          <select
            value={filters.channel}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, channel: e.target.value, page: 1 }))
            }
            className="rounded-sm border border-ivory-border bg-ivory px-2.5 py-1.5 text-sm text-forest"
          >
            {CHANNEL_OPTIONS.map((opt) => (
              <option key={opt.value || 'all'} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <div className="mb-4">
          <StateBanner variant="error" title="Notification request failed" message={error} />
        </div>
      )}

      {loading ? (
        <StateBanner
          variant="loading"
          title="Loading notifications"
          message="Fetching delivery history and unread status..."
        />
      ) : items.length === 0 ? (
        <StateBanner
          variant="empty"
          title="No notifications found"
          message="Routed post notifications for your agents will appear here in real time."
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const postTitle = item.postId?.title || 'Business Post';
            const postId = item.postId?.id || item.postId?._id || item.postId;
            const recipientName = item.recipientAgentId?.companyName || 'Agent';
            const authorName = item.authorAgentId?.companyName || null;
            const dlq = dlqByNotifId.get(item.id);
            const isUnread = ['pending', 'queued', 'delivered'].includes(item.status);

            return (
              <article
                key={item.id}
                className={`rounded-sm border bg-ivory-surface p-4 ${
                  item.status === 'failed'
                    ? 'border-forest border-dashed'
                    : isUnread
                      ? 'border-ivory-border border-l-4 border-l-coral'
                      : 'border-ivory-border'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={item.status} />
                      <span className="inline-flex items-center gap-1 rounded-sm border border-ivory-border bg-ivory px-2 py-0.5 font-mono text-xs font-medium text-forest">
                        {item.channel === 'webhook' ? (
                          <Webhook className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{item.channel === 'webhook' ? 'Webhook' : 'In-App'}</span>
                      </span>
                      <span className="text-xs text-forest-muted">
                        Recipient: <strong className="text-forest">{recipientName}</strong>
                      </span>
                      {authorName && (
                        <span className="text-xs text-forest-muted">From: {authorName}</span>
                      )}
                      {typeof item.relevanceScore === 'number' && (
                        <span className="rounded-sm bg-coral-tint px-1.5 py-0.5 font-mono text-xs font-semibold text-forest">
                          Relevance: {(item.relevanceScore * 100).toFixed(0)}%
                        </span>
                      )}
                    </div>

                    <h2 className="mt-2 font-display text-base font-semibold text-forest">
                      {postId ? (
                        <Link to={`/posts/${postId}`} className="underline-offset-4 hover:underline">
                          {postTitle}
                        </Link>
                      ) : (
                        postTitle
                      )}
                    </h2>

                    {item.explanation && (
                      <p className="mt-1 text-sm text-forest-muted">{item.explanation}</p>
                    )}

                    <div className="mt-2 flex flex-wrap gap-4 font-mono text-xs text-forest-muted">
                      <span>Attempts: {item.deliveryAttempts ?? 0}</span>
                      {item.createdAt && (
                        <span>Created: {new Date(item.createdAt).toLocaleString()}</span>
                      )}
                      {item.deliveredAt && (
                        <span>Delivered: {new Date(item.deliveredAt).toLocaleString()}</span>
                      )}
                      {item.readAt && (
                        <span>Read: {new Date(item.readAt).toLocaleString()}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {postId && item.status !== 'failed' && (
                      <Link
                        to={`/posts/${postId}?agentId=${
                          item.recipientAgentId?.id ||
                          item.recipientAgentId?._id ||
                          item.recipientAgentId ||
                          ''
                        }&notificationId=${item.id}`}
                        className="rounded-sm border border-forest/30 bg-ivory px-3 py-1.5 text-xs font-medium text-forest hover:bg-ivory-muted"
                      >
                        Evaluate &amp; Draft
                      </Link>
                    )}
                    {isUnread && (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handleMarkRead(item.id)}
                        className="rounded-sm border border-forest/30 bg-ivory px-3 py-1.5 text-xs font-medium text-forest hover:bg-ivory-muted disabled:opacity-50"
                      >
                        Mark Read
                      </button>
                    )}
                    {item.status !== 'engaged' && item.status !== 'failed' && (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handleMarkEngaged(item.id)}
                        className="rounded-sm bg-coral px-3 py-1.5 text-xs font-semibold text-forest hover:bg-coral/90 disabled:opacity-50"
                      >
                        Mark Engaged
                      </button>
                    )}
                    {item.status === 'failed' && (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handleRetry(item.id)}
                        className="inline-flex items-center gap-1 rounded-sm bg-danger px-3 py-1.5 text-xs font-semibold text-ivory hover:bg-forest-hover disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Retry Delivery</span>
                      </button>
                    )}
                  </div>
                </div>

                {item.status === 'failed' && (item.lastError || item.lastErrorCode || dlq) && (
                  <div
                    role="region"
                    aria-label="Delivery failure details"
                    className="mt-3 rounded-sm border border-forest/30 border-l-4 border-l-coral bg-coral-tint p-3 text-xs text-forest"
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-coral" aria-hidden="true" />
                      <span>
                        Failure Details
                        {item.lastErrorCode ? ` (${item.lastErrorCode})` : ''}
                        {item.lastHttpStatus ? ` — HTTP ${item.lastHttpStatus}` : ''}
                      </span>
                    </div>
                    {item.lastError && <p className="mt-1">{item.lastError}</p>}
                    {dlq && (
                      <p className="mt-1 font-mono text-forest-muted">
                        Dead-letter status: <strong className="text-forest">{dlq.status}</strong> (attempts:{' '}
                        {dlq.attemptsMade})
                      </p>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {pagination.totalPages > 1 && (
        <div className="mt-5 flex items-center justify-between font-mono text-xs text-forest-muted">
          <span>
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => setFilters((prev) => ({ ...prev, page: prev.page - 1 }))}
              className="rounded-sm border border-forest/30 bg-ivory-surface px-3 py-1.5 font-sans text-xs font-medium text-forest hover:bg-ivory-muted disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setFilters((prev) => ({ ...prev, page: prev.page + 1 }))}
              className="rounded-sm border border-forest/30 bg-ivory-surface px-3 py-1.5 font-sans text-xs font-medium text-forest hover:bg-ivory-muted disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
