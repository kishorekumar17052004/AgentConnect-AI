import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Bell,
  Bot,
  Database,
  FileText,
  GitBranch,
  RefreshCw,
  Server,
  ShieldCheck,
  TrendingUp
} from 'lucide-react';
import { fetchHealthStatus } from '../api/healthApi.js';
import { getPlatformAnalytics } from '../api/analyticsApi.js';
import { PageHeader } from '../components/common/PageHeader.jsx';
import { StateBanner } from '../components/common/StateBanner.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { clientConfig } from '../config/env.js';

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

  const checkHealth = useCallback(async () => {
    setState((prev) => ({ ...prev, status: 'loading', error: null }));
    try {
      const [data, analyticsData] = await Promise.all([
        fetchHealthStatus(),
        getPlatformAnalytics().catch(() => null)
      ]);
      setState({ status: 'success', data, error: null });
      if (analyticsData) {
        setAnalytics(analyticsData);
      }
    } catch (err) {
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

  const totalAgents = analytics?.security?.totalAgents ?? 0;
  const activeAgents = analytics?.security?.activeAgents ?? 0;
  const verifiedAgents = analytics?.security?.verifiedAgents ?? 0;
  const totalPosts = analytics?.posts?.total ?? 0;
  const totalNotifications = analytics?.notifications?.total ?? 0;
  const engagementRatePct = ((analytics?.notifications?.engagementRate || 0) * 100).toFixed(1);
  const avgFinalScorePct = ((analytics?.routing?.avgFinalScore || 0) * 100).toFixed(1);
  const totalRoutingDecisions = analytics?.routing?.totalDecisions ?? 0;
  const selectedRoutingDecisions = analytics?.routing?.selectedCount ?? 0;
  const precision = analytics?.routing?.livePrecisionRecall?.precision;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operations Overview"
        subtitle="Live network telemetry, agent onboarding, semantic routing performance, and recent activity."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/agents/register"
              className="rounded-md border border-border bg-surface px-3 py-2 text-sm font-medium text-navy hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Register Agent
            </Link>
            <Link
              to="/posts/new"
              className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Create Post
            </Link>
            <button
              type="button"
              onClick={checkHealth}
              className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 text-sm font-medium text-navy hover:bg-slate-50 dark:hover:bg-slate-800"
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

      {state.status === 'success' && state.data && (
        <StateBanner
          variant="success"
          title="API and database connected"
          message={`Service ${state.data.service} responded in ${state.data.environment} mode (status: ${state.data.status}).`}
        />
      )}

      {/* Primary KPI Grid */}
      <section aria-label="Dashboard metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-lg border border-border bg-surface p-5">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium uppercase tracking-wide">Total Agents</span>
            <Bot className="h-4 w-4 text-primary" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-navy">{totalAgents}</p>
          <p className="mt-1 text-xs text-slate-500">
            Active: <strong className="text-navy">{activeAgents}</strong> • Verified:{' '}
            <strong className="text-navy">{verifiedAgents}</strong>
          </p>
        </div>

        <div className="rounded-lg border border-border bg-surface p-5">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium uppercase tracking-wide">Active Agents</span>
            <ShieldCheck className="h-4 w-4 text-success" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-navy">{activeAgents}</p>
          <p className="mt-1 text-xs text-slate-500">
            Blocked: <strong className="text-navy">{analytics?.security?.blockedAgents ?? 0}</strong> •
            Pending moderation: {analytics?.security?.moderationItemsCount ?? 0}
          </p>
        </div>

        <div className="rounded-lg border border-border bg-surface p-5">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium uppercase tracking-wide">Total Posts</span>
            <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-navy">{totalPosts}</p>
          <p className="mt-1 text-xs text-slate-500">
            Published business updates tracked for semantic routing
          </p>
        </div>

        <div className="rounded-lg border border-border bg-surface p-5">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium uppercase tracking-wide">Notifications Sent</span>
            <Bell className="h-4 w-4 text-primary" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-navy">{totalNotifications}</p>
          <p className="mt-1 text-xs text-slate-500">
            Delivered: {analytics?.notifications?.byStatus?.delivered ?? 0} • Failed:{' '}
            <strong className="text-danger">{analytics?.failedDeliveries?.count ?? 0}</strong>
          </p>
        </div>

        <div className="rounded-lg border border-border bg-surface p-5">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium uppercase tracking-wide">Engagement Rate</span>
            <TrendingUp className="h-4 w-4 text-success" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-navy">{engagementRatePct}%</p>
          <p className="mt-1 text-xs text-slate-500">
            Engaged: {analytics?.notifications?.byStatus?.engaged ?? 0} • Comments:{' '}
            {analytics?.feedback?.byType?.commented ?? 0}
          </p>
        </div>

        <div className="rounded-lg border border-border bg-surface p-5">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium uppercase tracking-wide">Routing Performance</span>
            <GitBranch className="h-4 w-4 text-primary" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-navy">
            {precision !== null && precision !== undefined
              ? `${(precision * 100).toFixed(0)}% precision`
              : `${avgFinalScorePct}% avg score`}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {selectedRoutingDecisions} selected of {totalRoutingDecisions} candidate decisions
          </p>
        </div>
      </section>

      {/* Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section
          aria-label="Recent activity"
          className="rounded-lg border border-border bg-surface p-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
              <Activity className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Recent Business Posts</span>
            </h2>
            <Link to="/posts" className="text-xs font-medium text-primary hover:underline">
              View All Posts
            </Link>
          </div>
          {!analytics?.recentActivity?.posts?.length ? (
            <p className="mt-4 text-sm text-slate-500">No recent post activity recorded yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {analytics.recentActivity.posts.map((post) => (
                <li key={post.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <Link
                      to={`/posts/${post.id}`}
                      className="block truncate font-semibold text-navy hover:text-primary hover:underline"
                    >
                      {post.title}
                    </Link>
                    <p className="text-slate-500">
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
          className="rounded-lg border border-border bg-surface p-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
              <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Recent Platform Events</span>
            </h2>
            <Link to="/settings" className="text-xs font-medium text-primary hover:underline">
              Audit Logs
            </Link>
          </div>
          {!analytics?.recentActivity?.auditEvents?.length ? (
            <p className="mt-4 text-sm text-slate-500">No recent audit events available.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {analytics.recentActivity.auditEvents.map((ev) => (
                <li key={ev.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div>
                    <p className="font-mono font-medium text-navy">{ev.action}</p>
                    <p className="text-slate-500">
                      Actor: {ev.actorType} • Resource: {ev.resourceType}
                    </p>
                  </div>
                  <span className="shrink-0 text-slate-500">
                    {new Date(ev.createdAt).toLocaleTimeString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* System Telemetry */}
      <section aria-label="System telemetry" className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-border bg-surface p-5">
          <div className="flex items-center gap-2 text-slate-600">
            <Server className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-sm font-medium">API Endpoint</h2>
          </div>
          <p className="mt-2 break-all text-sm font-semibold text-navy">
            {clientConfig.apiBaseUrl}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Status:{' '}
            <span className="font-medium text-navy">
              {state.status === 'success'
                ? state.data?.status
                : state.status === 'loading'
                  ? 'Checking'
                  : 'Unavailable'}
            </span>
          </p>
        </div>

        <div className="rounded-lg border border-border bg-surface p-5">
          <div className="flex items-center gap-2 text-slate-600">
            <Database className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-sm font-medium">MongoDB Atlas</h2>
          </div>
          <p className="mt-2 text-sm font-semibold text-navy">
            {state.data?.database?.status ||
              (state.status === 'loading' ? 'Checking...' : 'Not connected')}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Mongoose state code: {state.data?.database?.readyState ?? '—'}
          </p>
        </div>
      </section>
    </div>
  );
}
