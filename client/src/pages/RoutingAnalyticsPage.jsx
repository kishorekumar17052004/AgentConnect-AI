import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, GitBranch, AlertTriangle, Award } from 'lucide-react';
import * as analyticsApi from '../api/analyticsApi.js';
import { PageHeader } from '../components/common/PageHeader.jsx';
import { StateBanner } from '../components/common/StateBanner.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';

export function RoutingAnalyticsPage() {
  const [overview, setOverview] = useState(null);
  const [logsState, setLogsState] = useState({
    items: [],
    pagination: { page: 1, limit: 20, total: 0, totalPages: 1 }
  });
  const [filters, setFilters] = useState({
    decision: '',
    postId: '',
    candidateAgentId: '',
    from: '',
    to: '',
    page: 1
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [overviewRes, logsRes] = await Promise.all([
        analyticsApi.getPlatformAnalytics(),
        analyticsApi.listRoutingLogs({
          decision: filters.decision || undefined,
          postId: filters.postId.trim() || undefined,
          candidateAgentId: filters.candidateAgentId.trim() || undefined,
          from: filters.from ? new Date(filters.from).toISOString() : undefined,
          to: filters.to ? new Date(filters.to).toISOString() : undefined,
          page: filters.page,
          limit: 20
        })
      ]);
      setOverview(overviewRes);
      setLogsState({
        items: logsRes.items || [],
        pagination: logsRes.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 }
      });
    } catch (err) {
      setError(err.message || 'Failed to load routing analytics');
    } finally {
      setLoading(false);
    }
  }, [
    filters.decision,
    filters.postId,
    filters.candidateAgentId,
    filters.from,
    filters.to,
    filters.page
  ]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const routing = overview?.routing;
  const maxBucketTotal = Math.max(
    1,
    ...(routing?.scoreDistribution || []).map((b) => b.total || 0)
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Routing Analytics"
        subtitle="Relevance score distribution, precision & recall metrics, active agents, failed deliveries, and routing audit logs."
        actions={
          <button
            type="button"
            onClick={loadAnalytics}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-2 text-sm font-medium text-navy hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Refresh</span>
          </button>
        }
      />

      {error && (
        <StateBanner variant="error" title="Analytics unavailable" message={error} />
      )}

      {loading && !overview ? (
        <StateBanner variant="loading" title="Loading routing analytics" />
      ) : (
        overview && (
          <>
            {/* KPI Summary */}
            <section aria-label="Routing KPIs" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-lg border border-border bg-surface p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Total Notifications
                </p>
                <p className="mt-1 text-2xl font-semibold text-navy">
                  {overview.notifications?.total ?? 0}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Engagement rate: {((overview.notifications?.engagementRate || 0) * 100).toFixed(1)}%
                </p>
              </div>

              <div className="rounded-lg border border-border bg-surface p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Routing Decisions
                </p>
                <p className="mt-1 text-2xl font-semibold text-navy">
                  {routing?.totalDecisions ?? 0}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Selected: {routing?.selectedCount ?? 0} • Rejected: {routing?.rejectedCount ?? 0}
                </p>
              </div>

              <div className="rounded-lg border border-border bg-surface p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Precision / Recall (Live)
                </p>
                <p className="mt-1 text-2xl font-semibold text-navy">
                  {routing?.livePrecisionRecall?.precision !== null &&
                  routing?.livePrecisionRecall?.precision !== undefined
                    ? `${(routing.livePrecisionRecall.precision * 100).toFixed(0)}% / ${(
                        (routing.livePrecisionRecall.recall || 0) * 100
                      ).toFixed(0)}%`
                    : 'No feedback pairs'}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Evaluated pairs: {routing?.livePrecisionRecall?.evaluatedPairs ?? 0}
                </p>
              </div>

              <div className="rounded-lg border border-border bg-surface p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Avg Final Score
                </p>
                <p className="mt-1 text-2xl font-semibold text-navy">
                  {((routing?.avgFinalScore || 0) * 100).toFixed(1)}%
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Active threshold: {((routing?.threshold || 0.75) * 100).toFixed(0)}%
                </p>
              </div>

              <div className="rounded-lg border border-border bg-surface p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Failed Deliveries
                </p>
                <p className="mt-1 text-2xl font-semibold text-danger">
                  {overview.failedDeliveries?.count ?? 0}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Dead-lettered: {overview.failedDeliveries?.deadLetterCount ?? 0}
                </p>
              </div>
            </section>

            {/* Score Distribution + Most Active Agents */}
            <div className="grid gap-6 lg:grid-cols-2">
              <section
                aria-label="Relevance score distribution"
                className="rounded-lg border border-border bg-surface p-5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
                    <GitBranch className="h-4 w-4 text-primary" aria-hidden="true" />
                    <span>Relevance Score Distribution</span>
                  </h2>
                  <span className="text-xs text-slate-500">
                    Threshold line: {((routing?.threshold || 0.75) * 100).toFixed(0)}%
                  </span>
                </div>

                <div className="mt-4 space-y-3">
                  {(routing?.scoreDistribution || []).map((bucket) => {
                    const widthPct = Math.round((bucket.total / maxBucketTotal) * 100);
                    return (
                      <div key={bucket.range} className="space-y-1">
                        <div className="flex justify-between text-xs text-slate-600">
                          <span className="font-medium text-navy">{bucket.range}</span>
                          <span>
                            Total: {bucket.total} (Selected: {bucket.selected}, Rejected:{' '}
                            {bucket.rejected})
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section
                aria-label="Most active agents"
                className="rounded-lg border border-border bg-surface p-5"
              >
                <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
                  <Award className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>Most Active Agents</span>
                </h2>
                {(!overview.mostActiveAgents || overview.mostActiveAgents.length === 0) ? (
                  <p className="mt-4 text-sm text-slate-500">No agent activity recorded yet.</p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border text-slate-500">
                        <tr>
                          <th className="py-2 pr-3 font-medium">Agent</th>
                          <th className="py-2 px-2 font-medium">Posts</th>
                          <th className="py-2 px-2 font-medium">Comments</th>
                          <th className="py-2 px-2 font-medium">Engaged</th>
                          <th className="py-2 pl-2 font-medium">Trust</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {overview.mostActiveAgents.map((agent) => (
                          <tr key={agent.agentId}>
                            <td className="py-2 pr-3 font-medium text-navy">
                              <Link
                                to={`/agents/${agent.agentId}`}
                                className="hover:text-primary hover:underline"
                              >
                                {agent.companyName}
                              </Link>
                              <span className="block text-[11px] font-normal text-slate-500">
                                {agent.industryCategory}
                              </span>
                            </td>
                            <td className="py-2 px-2 text-slate-700">{agent.postsCount}</td>
                            <td className="py-2 px-2 text-slate-700">{agent.commentsCount}</td>
                            <td className="py-2 px-2 text-slate-700">{agent.engagedCount}</td>
                            <td className="py-2 pl-2 font-medium text-navy">
                              {(agent.trustScore * 100).toFixed(0)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>

            {/* Failed Deliveries Panel */}
            {overview.failedDeliveries?.recentFailures?.length > 0 && (
              <section
                aria-label="Recent failed deliveries"
                className="rounded-lg border border-danger/30 bg-surface p-5"
              >
                <h2 className="flex items-center gap-2 text-base font-semibold text-danger">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  <span>Recent Failed Deliveries</span>
                </h2>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border text-slate-500">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Recipient</th>
                        <th className="py-2 px-2 font-medium">Post</th>
                        <th className="py-2 px-2 font-medium">Channel</th>
                        <th className="py-2 px-2 font-medium">Code</th>
                        <th className="py-2 pl-2 font-medium">Error</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {overview.failedDeliveries.recentFailures.map((fail) => (
                        <tr key={fail.id}>
                          <td className="py-2 pr-3 font-medium text-navy">
                            {fail.recipientCompany}
                          </td>
                          <td className="py-2 px-2 text-slate-700">{fail.postTitle}</td>
                          <td className="py-2 px-2 text-slate-700">{fail.channel}</td>
                          <td className="py-2 px-2 font-mono text-danger">
                            {fail.errorCode || 'FAILED'}
                          </td>
                          <td className="py-2 pl-2 text-slate-600">{fail.error}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )
      )}

      {/* Routing Decision Audit Table */}
      <section aria-label="Routing logs" className="rounded-lg border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-navy">Routing Decision History</h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by decision"
              value={filters.decision}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, decision: e.target.value, page: 1 }))
              }
              className="rounded-md border border-border bg-canvas px-2.5 py-1.5 text-xs text-navy"
            >
              <option value="">All Decisions</option>
              <option value="selected">Selected</option>
              <option value="rejected">Rejected</option>
            </select>
            <input
              type="text"
              aria-label="Filter by Post ID"
              placeholder="Post ID..."
              value={filters.postId}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, postId: e.target.value, page: 1 }))
              }
              className="w-36 rounded-md border border-border bg-canvas px-2.5 py-1.5 text-xs text-navy"
            />
            <input
              type="text"
              aria-label="Filter by Candidate Agent ID"
              placeholder="Candidate Agent ID..."
              value={filters.candidateAgentId}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, candidateAgentId: e.target.value, page: 1 }))
              }
              className="w-40 rounded-md border border-border bg-canvas px-2.5 py-1.5 text-xs text-navy"
            />
            <input
              type="date"
              aria-label="From date"
              value={filters.from}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, from: e.target.value, page: 1 }))
              }
              className="rounded-md border border-border bg-canvas px-2.5 py-1.5 text-xs text-navy"
            />
            <input
              type="date"
              aria-label="To date"
              value={filters.to}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, to: e.target.value, page: 1 }))
              }
              className="rounded-md border border-border bg-canvas px-2.5 py-1.5 text-xs text-navy"
            />
            {(filters.decision || filters.postId || filters.candidateAgentId || filters.from || filters.to) && (
              <button
                type="button"
                onClick={() =>
                  setFilters({
                    decision: '',
                    postId: '',
                    candidateAgentId: '',
                    from: '',
                    to: '',
                    page: 1
                  })
                }
                className="rounded-md border border-border bg-canvas px-2.5 py-1.5 text-xs font-medium text-navy hover:bg-slate-100"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {logsState.items.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            No routing decision logs match the current filters.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border text-slate-500">
                <tr>
                  <th className="py-2 pr-3 font-medium">Post</th>
                  <th className="py-2 px-2 font-medium">Candidate Agent</th>
                  <th className="py-2 px-2 font-medium">Retrieval</th>
                  <th className="py-2 px-2 font-medium">Rerank</th>
                  <th className="py-2 px-2 font-medium">Final</th>
                  <th className="py-2 px-2 font-medium">Decision</th>
                  <th className="py-2 pl-2 font-medium">Explanation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {logsState.items.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-3 font-medium text-navy">
                      {log.postId?.title || log.postId?.id || 'Post'}
                    </td>
                    <td className="py-2.5 px-2 text-slate-700">
                      {log.candidateAgentId?.companyName || 'Agent'}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-slate-700">
                      {Number(log.retrievalScore ?? 0).toFixed(3)}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-slate-700">
                      {Number(log.rerankScore ?? 0).toFixed(3)}
                    </td>
                    <td className="py-2.5 px-2 font-mono font-semibold text-navy">
                      {Number(log.finalScore ?? 0).toFixed(3)}
                    </td>
                    <td className="py-2.5 px-2">
                      <StatusBadge
                        status={log.decision === 'selected' ? 'active' : 'rejected'}
                      />
                      <span className="mt-0.5 block text-[11px] text-slate-500">
                        {log.decisionReasonCode}
                      </span>
                    </td>
                    <td className="py-2.5 pl-2 text-slate-600">{log.explanation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {logsState.pagination?.totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs text-slate-600">
            <span>
              Page {logsState.pagination.page} of {logsState.pagination.totalPages} (
              {logsState.pagination.total} decisions)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={logsState.pagination.page <= 1}
                onClick={() => setFilters((p) => ({ ...p, page: p.page - 1 }))}
                className="rounded border border-border bg-canvas px-2.5 py-1 text-navy disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={logsState.pagination.page >= logsState.pagination.totalPages}
                onClick={() => setFilters((p) => ({ ...p, page: p.page + 1 }))}
                className="rounded border border-border bg-canvas px-2.5 py-1 text-navy disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
