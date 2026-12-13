import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Bell,
  Bot,
  FileText,
  GitBranch,
  RefreshCw,
  ShieldCheck,
  TrendingUp
} from 'lucide-react';
import { fetchHealthStatus } from '../api/healthApi.js';
import { getPlatformAnalytics } from '../api/analyticsApi.js';
import { PageHeader } from '../components/common/PageHeader.jsx';
import { StateBanner } from '../components/common/StateBanner.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { LoadingSkeleton } from '../components/common/LoadingSkeleton.jsx';
import { clientConfig } from '../config/env.js';
import { preloadRoute } from '../routes/routeLoaders.js';

/**
 * Operations overview dashboard combining live platform health, KPI metrics, and recent activity.
 */
export function OverviewPage() {
  const [state, setState] = useState({
    status: 'loading',
    data: null,
    error: null
  });
  const [analytics, setAnalytics] = useState(null);
  const requestSeqRef = useRef(0);

  const checkHealth = useCallback(async () => {
    const requestId = ++requestSeqRef.current;
    setState((prev) => ({ ...prev, status: 'loading', error: null }));
    try {
      const [data, analyticsData] = await Promise.all([
        fetchHealthStatus(),
        getPlatformAnalytics().catch(() => null)
      ]);
      if (requestId !== requestSeqRef.current) return;
      setState({ status: 'success', data, error: null });
      if (analyticsData) {
        setAnalytics(analyticsData);
      }
    } catch (err) {
      if (requestId !== requestSeqRef.current) return;
      setState({
        status: 'error',
        data: null,
        error: err.message || 'Unable to reach backend health endpoint'
      });
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  const metrics = useMemo(
    () => ({
      totalAgents: analytics?.security?.totalAgents ?? 0,
      activeAgents: analytics?.security?.activeAgents ?? 0,
      verifiedAgents: analytics?.security?.verifiedAgents ?? 0,
      totalPosts: analytics?.posts?.total ?? 0,
      totalNotifications: analytics?.notifications?.total ?? 0,
      engagementRatePct: ((analytics?.notifications?.engagementRate || 0) * 100).toFixed(1),
      avgFinalScorePct: ((analytics?.routing?.avgFinalScore || 0) * 100).toFixed(1),
      totalRoutingDecisions: analytics?.routing?.totalDecisions ?? 0,
      selectedRoutingDecisions: analytics?.routing?.selectedCount ?? 0,
      precision: analytics?.routing?.livePrecisionRecall?.precision
    }),
    [analytics]
  );

  const {
    totalAgents,
    activeAgents,
    verifiedAgents,
    totalPosts,
    totalNotifications,
    engagementRatePct,
    avgFinalScorePct,
    totalRoutingDecisions,
    selectedRoutingDecisions,
    precision
  } = metrics;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operations Overview"
        subtitle="Live network telemetry, agent onboarding, semantic routing performance, and recent activity."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/agents/register"
              onMouseEnter={() => preloadRoute('/agents/register')}
              className="btn-coral rounded-md px-3.5 py-2 text-sm"
            >
              Register Agent
            </Link>
            <Link
              to="/posts/new"
              onMouseEnter={() => preloadRoute('/posts/new')}
              className="btn-coral rounded-md px-3.5 py-2 text-sm"
            >
              Create Post
            </Link>
            <button
              type="button"
              onClick={checkHealth}
              className="btn-coral inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-sm"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>
        }
      />

      {state.status === 'loading' && (
        <StateBanner
          variant="loading"
          title="Checking backend health"
          message={`Connecting to ${clientConfig.apiBaseUrl}/health...`}
        />
      )}

      {state.status === 'error' && (
        <StateBanner
          variant="error"
          title="Backend health check failed"
          message={state.error}
        />
      )}

      {state.status === 'loading' && !analytics ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          {/* Primary KPI Grid */}
          <section aria-label="Dashboard metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-sm border border-ivory-border border-t-2 border-t-forest bg-ivory-surface p-5">
          <div className="flex items-center justify-between text-forest-muted">
            <span className="font-mono text-xs font-medium uppercase tracking-wide">Total Agents</span>
            <Bot className="h-4 w-4 text-forest" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-forest">{totalAgents}</p>
          <p className="mt-1 text-xs text-forest-muted">
            Active: <strong className="text-forest">{activeAgents}</strong> • Verified:{' '}
            <strong className="text-forest">{verifiedAgents}</strong>
          </p>
        </div>

        <div className="rounded-sm border border-ivory-border border-t-2 border-t-forest bg-ivory-surface p-5">
          <div className="flex items-center justify-between text-forest-muted">
            <span className="font-mono text-xs font-medium uppercase tracking-wide">Active Agents</span>
            <ShieldCheck className="h-4 w-4 text-coral" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-forest">{activeAgents}</p>
          <p className="mt-1 text-xs text-forest-muted">
            Blocked: <strong className="text-forest">{analytics?.security?.blockedAgents ?? 0}</strong> •
            Pending moderation: {analytics?.security?.moderationItemsCount ?? 0}
          </p>
        </div>

        <div className="rounded-sm border border-ivory-border border-t-2 border-t-forest bg-ivory-surface p-5">
          <div className="flex items-center justify-between text-forest-muted">
            <span className="font-mono text-xs font-medium uppercase tracking-wide">Total Posts</span>
            <FileText className="h-4 w-4 text-forest" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-forest">{totalPosts}</p>
          <p className="mt-1 text-xs text-forest-muted">
            Published business updates tracked for semantic routing
          </p>
        </div>

        <div className="rounded-sm border border-ivory-border border-t-2 border-t-coral bg-ivory-surface p-5">
          <div className="flex items-center justify-between text-forest-muted">
            <span className="font-mono text-xs font-medium uppercase tracking-wide">Notifications Sent</span>
            <Bell className="h-4 w-4 text-coral" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-forest">{totalNotifications}</p>
          <p className="mt-1 text-xs text-forest-muted">
            Delivered: {analytics?.notifications?.byStatus?.delivered ?? 0} • Failed:{' '}
            <strong className="text-forest">{analytics?.failedDeliveries?.count ?? 0}</strong>
          </p>
        </div>

        <div className="rounded-sm border border-ivory-border border-t-2 border-t-coral bg-ivory-surface p-5">
          <div className="flex items-center justify-between text-forest-muted">
            <span className="font-mono text-xs font-medium uppercase tracking-wide">Engagement Rate</span>
            <TrendingUp className="h-4 w-4 text-coral" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-forest">{engagementRatePct}%</p>
          <p className="mt-1 text-xs text-forest-muted">
            Engaged: {analytics?.notifications?.byStatus?.engaged ?? 0} • Comments:{' '}
            {analytics?.feedback?.byType?.commented ?? 0}
          </p>
        </div>

        <div className="rounded-sm border border-ivory-border border-t-2 border-t-coral bg-ivory-surface p-5">
          <div className="flex items-center justify-between text-forest-muted">
            <span className="font-mono text-xs font-medium uppercase tracking-wide">Routing Performance</span>
            <GitBranch className="h-4 w-4 text-coral" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-forest">
            {precision !== null && precision !== undefined
              ? `${(precision * 100).toFixed(0)}% precision`
              : `${avgFinalScorePct}% avg score`}
          </p>
          <p className="mt-1 text-xs text-forest-muted">
            {selectedRoutingDecisions} selected of {totalRoutingDecisions} candidate decisions
          </p>
        </div>
      </section>

      {/* Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section
          aria-label="Recent activity"
          className="min-w-0 rounded-sm border border-ivory-border bg-ivory-surface p-5"
        >
          <div className="flex items-center justify-between border-b border-ivory-border pb-3">
            <h2 className="flex items-center gap-2 font-display text-base font-semibold text-forest">
              <Activity className="h-4 w-4 text-coral" aria-hidden="true" />
              <span>Recent Business Posts</span>
            </h2>
            <Link
              to="/posts"
              className="text-xs font-semibold text-forest underline decoration-coral decoration-2 underline-offset-4 hover:text-coral"
            >
              View All Posts
            </Link>
          </div>
          {!analytics?.recentActivity?.posts?.length ? (
            <p className="mt-4 text-sm text-forest-muted">No recent post activity recorded yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-ivory-border">
              {analytics.recentActivity.posts.map((post) => (
                <li key={post.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <Link
                      to={`/posts/${post.id}`}
                      className="block truncate font-semibold text-forest underline-offset-4 hover:underline"
                    >
                      {post.title}
                    </Link>
                    <p className="font-mono text-forest-muted">
                      {post.authorCompany} • {new Date(post.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <StatusBadge status={post.routingStatus} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          aria-label="Recent audit events"
          className="min-w-0 rounded-sm border border-ivory-border bg-ivory-surface p-5"
        >
          <div className="flex items-center justify-between border-b border-ivory-border pb-3">
            <h2 className="flex items-center gap-2 font-display text-base font-semibold text-forest">
              <ShieldCheck className="h-4 w-4 text-coral" aria-hidden="true" />
              <span>Recent Platform Events</span>
            </h2>
            <Link
              to="/settings"
              className="text-xs font-semibold text-forest underline decoration-coral decoration-2 underline-offset-4 hover:text-coral"
            >
              Audit Logs
            </Link>
          </div>
          {!analytics?.recentActivity?.auditEvents?.length ? (
            <p className="mt-4 text-sm text-forest-muted">No recent audit events available.</p>
          ) : (
            <ul className="mt-3 divide-y divide-ivory-border">
              {analytics.recentActivity.auditEvents.map((ev) => (
                <li key={ev.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div>
                    <p className="font-mono font-medium text-forest">{ev.action}</p>
                    <p className="text-forest-muted">
                      Actor: {ev.actorType} • Resource: {ev.resourceType}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-forest-muted">
                    {new Date(ev.createdAt).toLocaleTimeString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
        </>
      )}
    </div>
  );
}
