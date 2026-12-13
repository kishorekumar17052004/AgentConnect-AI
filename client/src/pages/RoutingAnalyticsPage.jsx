import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, GitBranch, AlertTriangle, Award } from 'lucide-react';
import * as analyticsApi from '../api/analyticsApi.js';
import { useDebouncedValue } from '../hooks/useDebouncedValue.js';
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

  const debouncedPostId = useDebouncedValue(filters.postId, 250);
  const debouncedCandidateId = useDebouncedValue(filters.candidateAgentId, 250);
  const requestSeqRef = useRef(0);

  const loadAnalytics = useCallback(async () => {
    const requestId = ++requestSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const [overviewRes, logsRes] = await Promise.all([
        analyticsApi.getPlatformAnalytics(),
        analyticsApi.listRoutingLogs({
          decision: filters.decision || undefined,
          postId: debouncedPostId.trim() || undefined,
          candidateAgentId: debouncedCandidateId.trim() || undefined,
          from: filters.from ? new Date(filters.from).toISOString() : undefined,
          to: filters.to ? new Date(filters.to).toISOString() : undefined,
          page: filters.page,
          limit: 20
        })
      ]);
      if (requestId !== requestSeqRef.current) return;
      setOverview(overviewRes);
      setLogsState({
        items: logsRes.items || [],
        pagination: logsRes.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 }
      });
    } catch (err) {
      if (requestId !== requestSeqRef.current) return;
      setError(err.message || 'Failed to load routing analytics');
    } finally {
      if (requestId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [
    filters.decision,
    debouncedPostId,
    debouncedCandidateId,
    filters.from,
    filters.to,
    filters.page
  ]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const routing = overview?.routing;
  const maxBucketTotal = useMemo(
    () => Math.max(1, ...(routing?.scoreDistribution || []).map((b) => b.total || 0)),
    [routing?.scoreDistribution]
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
            className="btn-coral inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-sm"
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
              <div className="rounded-sm border border-ivory-border border-t-2 border-t-forest bg-ivory-surface p-4">
                <p className="font-mono text-xs font-medium uppercase tracking-wide text-forest-muted">
                  Total Notifications
                </p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-forest">
                  {overview.notifications?.total ?? 0}
                </p>
                <p className="mt-1 text-xs text-forest-muted">
                  Engagement rate: {((overview.notifications?.engagementRate || 0) * 100).toFixed(1)}%
                </p>
              </div>

              <div className="rounded-sm border border-ivory-border border-t-2 border-t-coral bg-ivory-surface p-4">
                <p className="font-mono text-xs font-medium uppercase tracking-wide text-forest-muted">
                  Routing Decisions
                </p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-forest">
                  {routing?.totalDecisions ?? 0}
                </p>
                <p className="mt-1 text-xs text-forest-muted">
                  Selected: {routing?.selectedCount ?? 0} • Rejected: {routing?.rejectedCount ?? 0}
                </p>
              </div>

              <div className="rounded-sm border border-ivory-border border-t-2 border-t-coral bg-ivory-surface p-4">
                <p className="font-mono text-xs font-medium uppercase tracking-wide text-forest-muted">
                  Precision / Recall (Live)
                </p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-forest">
                  {routing?.livePrecisionRecall?.precision !== null &&
                  routing?.livePrecisionRecall?.precision !== undefined
                    ? `${(routing.livePrecisionRecall.precision * 100).toFixed(0)}% / ${(
                        (routing.livePrecisionRecall.recall || 0) * 100
                      ).toFixed(0)}%`
                    : 'No feedback pairs'}
                </p>
                <p className="mt-1 text-xs text-forest-muted">
                  Evaluated pairs: {routing?.livePrecisionRecall?.evaluatedPairs ?? 0}
                </p>
              </div>

              <div className="rounded-sm border border-ivory-border border-t-2 border-t-coral bg-ivory-surface p-4">
                <p className="font-mono text-xs font-medium uppercase tracking-wide text-forest-muted">
                  Avg Final Score
                </p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-forest">
                  {((routing?.avgFinalScore || 0) * 100).toFixed(1)}%
                </p>
                <p className="mt-1 text-xs text-forest-muted">
                  Active threshold: {((routing?.threshold || 0.75) * 100).toFixed(0)}%
                </p>
              </div>

              <div className="rounded-sm border border-ivory-border border-t-2 border-t-forest bg-ivory-surface p-4">
                <p className="font-mono text-xs font-medium uppercase tracking-wide text-forest-muted">
                  Failed Deliveries
                </p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-forest">
                  {overview.failedDeliveries?.count ?? 0}
                </p>
                <p className="mt-1 text-xs text-forest-muted">
                  Dead-lettered: {overview.failedDeliveries?.deadLetterCount ?? 0}
                </p>
              </div>
            </section>

            {/* Score Distribution + Most Active Agents */}
            <div className="grid gap-6 lg:grid-cols-2">
              <section
                aria-label="Relevance score distribution"
                className="min-w-0 rounded-sm border border-ivory-border bg-ivory-surface p-5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-ivory-border pb-3">
                  <h2 className="flex items-center gap-2 font-display text-base font-semibold text-forest">
                    <GitBranch className="h-4 w-4 text-coral" aria-hidden="true" />
                    <span>Relevance Score Distribution</span>
                  </h2>
                  <span className="rounded-sm bg-coral-tint px-2 py-0.5 font-mono text-xs font-semibold text-forest">
                    Threshold: {((routing?.threshold || 0.75) * 100).toFixed(0)}%
                  </span>
                </div>

                <div className="mt-4 space-y-3">
                  {(routing?.scoreDistribution || []).map((bucket) => {
                    const widthPct = Math.round((bucket.total / maxBucketTotal) * 100);
                    return (
                      <div key={bucket.range} className="space-y-1">
                        <div className="flex justify-between font-mono text-xs text-forest-muted">
                          <span className="font-semibold text-forest">{bucket.range}</span>
                          <span>
                            Total: {bucket.total} (Selected: {bucket.selected}, Rejected:{' '}
                            {bucket.rejected})
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-sm border border-ivory-border bg-ivory">
                          <div
                            className="h-full bg-coral"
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
                className="min-w-0 rounded-sm border border-ivory-border bg-ivory-surface p-5"
              >
                <h2 className="flex items-center gap-2 border-b border-ivory-border pb-3 font-display text-base font-semibold text-forest">
                  <Award className="h-4 w-4 text-coral" aria-hidden="true" />
                  <span>Most Active Agents</span>
                </h2>
                {(!overview.mostActiveAgents || overview.mostActiveAgents.length === 0) ? (
                  <p className="mt-4 text-sm text-forest-muted">No agent activity recorded yet.</p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-ivory-border bg-ivory-muted font-mono uppercase text-forest">
                        <tr>
                          <th className="py-2 pr-3 pl-2 font-medium">Agent</th>
                          <th className="py-2 px-2 font-medium">Posts</th>
                          <th className="py-2 px-2 font-medium">Comments</th>
                          <th className="py-2 px-2 font-medium">Engaged</th>
                          <th className="py-2 pl-2 font-medium">Trust</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ivory-border">
                        {overview.mostActiveAgents.map((agent) => (
                          <tr key={agent.agentId} className="hover:bg-ivory-muted/40">
                            <td className="py-2 pr-3 pl-2 font-semibold text-forest">
                              <Link
                                to={`/agents/${agent.agentId}`}
                                className="underline-offset-4 hover:underline"
                              >
                                {agent.companyName}
                              </Link>
                              <span className="block font-mono text-[11px] font-normal text-forest-muted">
                                {agent.industryCategory}
                              </span>
                            </td>
                            <td className="py-2 px-2 font-mono text-forest">{agent.postsCount}</td>
                            <td className="py-2 px-2 font-mono text-forest">{agent.commentsCount}</td>
                            <td className="py-2 px-2 font-mono text-forest">{agent.engagedCount}</td>
                            <td className="py-2 pl-2 font-mono font-semibold text-forest">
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
                className="rounded-sm border border-forest/35 border-l-4 border-l-coral bg-ivory-surface p-5"
              >
                <h2 className="flex items-center gap-2 font-display text-base font-semibold text-forest">
                  <AlertTriangle className="h-4 w-4 text-coral" aria-hidden="true" />
                  <span>Recent Failed Deliveries</span>
                </h2>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-ivory-border bg-ivory-muted font-mono uppercase text-forest">
                      <tr>
                        <th className="py-2 pr-3 pl-2 font-medium">Recipient</th>
                        <th className="py-2 px-2 font-medium">Post</th>
                        <th className="py-2 px-2 font-medium">Channel</th>
                        <th className="py-2 px-2 font-medium">Code</th>
                        <th className="py-2 pl-2 font-medium">Error</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ivory-border">
                      {overview.failedDeliveries.recentFailures.map((fail) => (
                        <tr key={fail.id} className="hover:bg-ivory-muted/40">
                          <td className="py-2 pr-3 pl-2 font-semibold text-forest">
                            {fail.recipientCompany}
                          </td>
                          <td className="py-2 px-2 text-forest-muted">{fail.postTitle}</td>
                          <td className="py-2 px-2 font-mono text-forest">{fail.channel}</td>
                          <td className="py-2 px-2 font-mono font-semibold text-forest">
                            {fail.errorCode || 'FAILED'}
                          </td>
                          <td className="py-2 pl-2 text-forest-muted">{fail.error}</td>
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
      <section aria-label="Routing logs" className="rounded-sm border border-ivory-border bg-ivory-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-forest">
            Routing Decision History
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by decision"
              value={filters.decision}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, decision: e.target.value, page: 1 }))
              }
              className="rounded-sm border border-ivory-border bg-ivory px-2.5 py-1.5 text-xs text-forest"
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
              className="w-36 rounded-sm border border-ivory-border bg-ivory px-2.5 py-1.5 text-xs text-forest"
            />
            <input
              type="text"
              aria-label="Filter by Candidate Agent ID"
              placeholder="Candidate Agent ID..."
              value={filters.candidateAgentId}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, candidateAgentId: e.target.value, page: 1 }))
              }
              className="w-40 rounded-sm border border-ivory-border bg-ivory px-2.5 py-1.5 text-xs text-forest"
            />
            <input
              type="date"
              aria-label="From date"
              value={filters.from}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, from: e.target.value, page: 1 }))
              }
              className="rounded-sm border border-ivory-border bg-ivory px-2.5 py-1.5 text-xs text-forest"
            />
            <input
              type="date"
              aria-label="To date"
              value={filters.to}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, to: e.target.value, page: 1 }))
              }
              className="rounded-sm border border-ivory-border bg-ivory px-2.5 py-1.5 text-xs text-forest"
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
                className="btn-secondary rounded-md px-2.5 py-1.5 text-xs"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {logsState.items.length === 0 ? (
          <p className="mt-4 text-sm text-forest-muted">
            No routing decision logs match the current filters.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-ivory-border bg-ivory-muted font-mono uppercase text-forest">
                <tr>
                  <th className="py-2 pr-3 pl-2 font-medium">Post</th>
                  <th className="py-2 px-2 font-medium">Candidate Agent</th>
                  <th className="py-2 px-2 font-medium">Retrieval</th>
                  <th className="py-2 px-2 font-medium">Rerank</th>
                  <th className="py-2 px-2 font-medium">Final</th>
                  <th className="py-2 px-2 font-medium">Decision</th>
                  <th className="py-2 pl-2 font-medium">Explanation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-border">
                {logsState.items.map((log) => (
                  <tr
                    key={log.id}
                    className={
                      log.decision === 'selected'
                        ? 'border-l-2 border-l-coral bg-coral-tint/25'
                        : 'hover:bg-ivory-muted/40'
                    }
                  >
                    <td className="py-2.5 pr-3 pl-2 font-semibold text-forest">
                      {log.postId?.title || log.postId?.id || 'Post'}
                    </td>
                    <td className="py-2.5 px-2 text-forest">
                      {log.candidateAgentId?.companyName || 'Agent'}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-forest-muted">
                      {Number(log.retrievalScore ?? 0).toFixed(3)}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-forest-muted">
                      {Number(log.rerankScore ?? 0).toFixed(3)}
                    </td>
                    <td className="py-2.5 px-2 font-mono font-semibold text-forest">
                      {Number(log.finalScore ?? 0).toFixed(3)}
                    </td>
                    <td className="py-2.5 px-2">
                      <StatusBadge
                        status={log.decision === 'selected' ? 'active' : 'rejected'}
                      />
                      <span className="mt-0.5 block font-mono text-[11px] text-forest-muted">
                        {log.decisionReasonCode}
                      </span>
                    </td>
                    <td className="py-2.5 pl-2 text-forest-muted">{log.explanation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {logsState.pagination?.totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between border-t border-ivory-border pt-3 font-mono text-xs text-forest-muted">
            <span>
              Page {logsState.pagination.page} of {logsState.pagination.totalPages} (
              {logsState.pagination.total} decisions)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={logsState.pagination.page <= 1}
                onClick={() => setFilters((p) => ({ ...p, page: p.page - 1 }))}
                className="btn-secondary rounded-md px-2.5 py-1 text-xs disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                aria-current="page"
                className="btn-coral rounded-md px-2.5 py-1 text-xs"
              >
                {logsState.pagination.page}
              </button>
              <button
                type="button"
                disabled={logsState.pagination.page >= logsState.pagination.totalPages}
                onClick={() => setFilters((p) => ({ ...p, page: p.page + 1 }))}
                className="btn-secondary rounded-md px-2.5 py-1 text-xs disabled:opacity-50"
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
