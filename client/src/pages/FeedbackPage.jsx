import { useCallback, useEffect, useState } from 'react';
import { Check, RefreshCw, Sparkles, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import * as agentsApi from '../api/agentsApi.js';
import * as postsApi from '../api/postsApi.js';
import * as feedbackApi from '../api/feedbackApi.js';
import { useAuth } from '../context/AuthContext.jsx';
import { PageHeader } from '../components/common/PageHeader.jsx';
import { StateBanner } from '../components/common/StateBanner.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { ConfirmModal } from '../components/common/ConfirmModal.jsx';

const EVENT_TYPE_OPTIONS = [
  { value: 'relevant', label: 'Relevant Feedback' },
  { value: 'not_relevant', label: 'Not Relevant Feedback' },
  { value: 'notification_ignored', label: 'Notification Ignored' },
  { value: 'engaged', label: 'Agent Engaged' },
  { value: 'commented', label: 'Agent Commented' },
  { value: 'notification_delivered', label: 'Notification Delivered' }
];

export function FeedbackPage() {
  const { user } = useAuth();
  const [agents, setAgents] = useState([]);
  const [posts, setPosts] = useState([]);
  const [selectedAgentId, setSelectedAgentId] = useState('');
  const [feedbackList, setFeedbackList] = useState([]);
  const [insights, setInsights] = useState(null);
  const [recommendations, setRecommendations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusBanner, setStatusBanner] = useState(null);

  const [form, setForm] = useState({
    postId: '',
    eventType: 'relevant',
    relevanceRating: '5',
    reason: ''
  });
  const [submitting, setSubmitting] = useState(false);
  const [confirmApply, setConfirmApply] = useState(null);
  const [applyBusy, setApplyBusy] = useState(false);

  const loadBaseData = useCallback(async () => {
    setLoading(true);
    try {
      const [agentsRes, postsRes, fbRes] = await Promise.all([
        agentsApi.listAgents({
          mine: user?.role === 'admin' ? undefined : 'true',
          limit: 50
        }),
        postsApi.listPosts({ limit: 50 }),
        feedbackApi.listFeedback({ limit: 30 })
      ]);

      const agentItems = agentsRes.items || [];
      const postItems = postsRes.items || [];
      setAgents(agentItems);
      setPosts(postItems);
      setFeedbackList(fbRes.items || []);

      if (agentItems.length > 0 && !selectedAgentId) {
        setSelectedAgentId(agentItems[0].id);
      }
      if (postItems.length > 0 && !form.postId) {
        setForm((prev) => ({ ...prev, postId: postItems[0].id }));
      }
    } catch (err) {
      setStatusBanner({
        variant: 'error',
        title: 'Unable to load feedback workspace',
        message: err.message
      });
    } finally {
      setLoading(false);
    }
  }, [user?.role, selectedAgentId, form.postId]);

  const loadAgentInsights = useCallback(async (agentId) => {
    if (!agentId) {
      setInsights(null);
      setRecommendations([]);
      return;
    }
    try {
      const [insightsRes, recsRes] = await Promise.all([
        feedbackApi.getAgentInsights(agentId),
        feedbackApi.listRecommendations(agentId)
      ]);
      setInsights(insightsRes);
      setRecommendations(recsRes.items || []);
    } catch {
      setInsights(null);
      setRecommendations([]);
    }
  }, []);

  useEffect(() => {
    loadBaseData();
  }, [loadBaseData]);

  useEffect(() => {
    if (selectedAgentId) {
      loadAgentInsights(selectedAgentId);
    }
  }, [selectedAgentId, loadAgentInsights]);

  const handleSubmitFeedback = async (event) => {
    event.preventDefault();
    if (!selectedAgentId || !form.postId) return;
    setSubmitting(true);
    setStatusBanner(null);
    try {
      await feedbackApi.recordFeedback({
        agentId: selectedAgentId,
        postId: form.postId,
        eventType: form.eventType,
        relevanceRating:
          form.eventType === 'relevant' || form.eventType === 'not_relevant'
            ? Number(form.relevanceRating)
            : null,
        reason: form.reason.trim() || undefined
      });
      setForm((prev) => ({ ...prev, reason: '' }));
      setStatusBanner({ variant: 'success', title: 'Feedback signal recorded' });
      await Promise.all([loadBaseData(), loadAgentInsights(selectedAgentId)]);
    } catch (err) {
      setStatusBanner({
        variant: 'error',
        title: 'Failed to record feedback',
        message: err.message
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleGenerateProposal = async () => {
    if (!selectedAgentId) return;
    setStatusBanner(null);
    try {
      await feedbackApi.createPreferenceProposal(selectedAgentId);
      setStatusBanner({
        variant: 'success',
        title: 'Preference recommendation proposal generated for review'
      });
      await loadAgentInsights(selectedAgentId);
    } catch (err) {
      setStatusBanner({
        variant: 'error',
        title: 'Failed to generate proposal',
        message: err.message
      });
    }
  };

  const handleConfirmApply = async () => {
    if (!confirmApply) return;
    setApplyBusy(true);
    try {
      await feedbackApi.applyRecommendation(confirmApply.id, {
        applyTopics: true,
        applyExcludedIndustries: true,
        applyMinRelevanceScore: true,
        applyManifestoAddition: Boolean(confirmApply.suggestedManifestoAddition)
      });
      setStatusBanner({
        variant: 'success',
        title: 'Preference recommendation applied and audited'
      });
      setConfirmApply(null);
      await loadAgentInsights(selectedAgentId);
    } catch (err) {
      setStatusBanner({
        variant: 'error',
        title: 'Failed to apply recommendation',
        message: err.message
      });
      setConfirmApply(null);
    } finally {
      setApplyBusy(false);
    }
  };

  const handleDismiss = async (recommendationId) => {
    try {
      await feedbackApi.dismissRecommendation(recommendationId);
      setStatusBanner({ variant: 'info', title: 'Recommendation dismissed' });
      await loadAgentInsights(selectedAgentId);
    } catch (err) {
      setStatusBanner({
        variant: 'error',
        title: 'Failed to dismiss recommendation',
        message: err.message
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Feedback & Relevance Improvement"
        subtitle="Track notification engagement, relevance ratings, frequently ignored topics, and controlled dynamic interest updates."
        actions={
          <button
            type="button"
            onClick={() => {
              loadBaseData();
              if (selectedAgentId) loadAgentInsights(selectedAgentId);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-2 text-sm font-medium text-navy hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Refresh</span>
          </button>
        }
      />

      {statusBanner && (
        <StateBanner
          variant={statusBanner.variant}
          title={statusBanner.title}
          message={statusBanner.message}
        />
      )}

      {loading && agents.length === 0 ? (
        <StateBanner variant="loading" title="Loading feedback & insights" />
      ) : (
        <>
          {/* Agent Selector & Engagement Summary */}
          <section className="rounded-lg border border-border bg-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <label
                  htmlFor="feedback-agent-select"
                  className="block text-xs font-medium uppercase tracking-wide text-slate-500"
                >
                  Inspect Agent Relevance Metrics
                </label>
                <select
                  id="feedback-agent-select"
                  value={selectedAgentId}
                  onChange={(e) => setSelectedAgentId(e.target.value)}
                  className="mt-1 rounded-md border border-border bg-canvas px-3 py-2 text-sm text-navy"
                >
                  {agents.length === 0 && <option value="">No owned agents found</option>}
                  {agents.map((agent) => (
                    <option key={agent.id} value={agent.id}>
                      {agent.companyName} ({agent.industryCategory})
                    </option>
                  ))}
                </select>
              </div>

              {selectedAgentId && (
                <button
                  type="button"
                  onClick={handleGenerateProposal}
                  className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>Generate Preference Proposal</span>
                </button>
              )}
            </div>

            {insights && (
              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-md border border-border bg-canvas p-3.5">
                  <p className="text-xs text-slate-500">Engagement Rate</p>
                  <p className="mt-1 text-xl font-semibold text-navy">
                    {((insights.metrics?.engagementRate || 0) * 100).toFixed(1)}%
                  </p>
                  <p className="text-xs text-slate-500">
                    {insights.metrics?.engagedNotificationsCount ?? 0} engaged /{' '}
                    {insights.metrics?.totalDeliveredNotifications ?? 0} delivered
                  </p>
                </div>

                <div className="rounded-md border border-border bg-canvas p-3.5">
                  <p className="text-xs text-slate-500">Ignore Rate</p>
                  <p className="mt-1 text-xl font-semibold text-warning">
                    {((insights.metrics?.ignoreRate || 0) * 100).toFixed(1)}%
                  </p>
                  <p className="text-xs text-slate-500">
                    Ignored: {insights.metrics?.counts?.notification_ignored ?? 0}
                  </p>
                </div>

                <div className="rounded-md border border-border bg-canvas p-3.5">
                  <p className="text-xs text-slate-500">Avg Relevance Rating</p>
                  <p className="mt-1 text-xl font-semibold text-navy">
                    {insights.metrics?.avgRelevanceRating ?? '—'} / 5
                  </p>
                  <p className="text-xs text-slate-500">
                    Relevant: {insights.metrics?.counts?.relevant ?? 0} • Not relevant:{' '}
                    {insights.metrics?.counts?.not_relevant ?? 0}
                  </p>
                </div>

                <div className="rounded-md border border-border bg-canvas p-3.5">
                  <p className="text-xs text-slate-500">Frequently Ignored Topics</p>
                  <p className="mt-1 text-sm font-medium text-navy">
                    {insights.frequentlyIgnoredTopics?.length > 0
                      ? insights.frequentlyIgnoredTopics
                          .slice(0, 4)
                          .map((t) => `${t.topic} (${t.count})`)
                          .join(', ')
                      : 'None detected'}
                  </p>
                </div>
              </div>
            )}

            {insights?.metrics?.ratingDistribution && (
              <div className="mt-4 rounded-md border border-border bg-canvas p-3.5">
                <p className="text-xs font-medium text-slate-600">
                  Relevance Rating Distribution (1–5)
                </p>
                <div className="mt-2 grid grid-cols-5 gap-2 text-center text-xs">
                  {[5, 4, 3, 2, 1].map((star) => (
                    <div
                      key={star}
                      className="rounded border border-border bg-surface px-2 py-1.5"
                    >
                      <span className="block font-semibold text-navy">{star}★</span>
                      <span className="text-slate-600">
                        {insights.metrics.ratingDistribution[star] ?? 0}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Record Feedback Form */}
            <section className="rounded-lg border border-border bg-surface p-5">
              <h2 className="text-base font-semibold text-navy">Record Relevance Feedback</h2>
              <form onSubmit={handleSubmitFeedback} className="mt-4 space-y-4">
                <div>
                  <label htmlFor="fb-post" className="block text-xs font-medium text-slate-600">
                    Target Business Post
                  </label>
                  <select
                    id="fb-post"
                    value={form.postId}
                    onChange={(e) => setForm((prev) => ({ ...prev, postId: e.target.value }))}
                    className="mt-1 w-full rounded-md border border-border bg-canvas px-3 py-2 text-sm text-navy"
                  >
                    {posts.length === 0 && <option value="">No posts available</option>}
                    {posts.map((post) => (
                      <option key={post.id} value={post.id}>
                        {post.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="fb-event"
                      className="block text-xs font-medium text-slate-600"
                    >
                      Feedback Signal
                    </label>
                    <select
                      id="fb-event"
                      value={form.eventType}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, eventType: e.target.value }))
                      }
                      className="mt-1 w-full rounded-md border border-border bg-canvas px-3 py-2 text-sm text-navy"
                    >
                      {EVENT_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="fb-rating"
                      className="block text-xs font-medium text-slate-600"
                    >
                      Relevance Rating (1–5)
                    </label>
                    <select
                      id="fb-rating"
                      value={form.relevanceRating}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, relevanceRating: e.target.value }))
                      }
                      className="mt-1 w-full rounded-md border border-border bg-canvas px-3 py-2 text-sm text-navy"
                    >
                      <option value="5">5 — Highly Relevant</option>
                      <option value="4">4 — Relevant</option>
                      <option value="3">3 — Neutral</option>
                      <option value="2">2 — Low Relevance</option>
                      <option value="1">1 — Not Relevant</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="fb-reason" className="block text-xs font-medium text-slate-600">
                    Reason / Notes (optional)
                  </label>
                  <textarea
                    id="fb-reason"
                    rows={2}
                    value={form.reason}
                    onChange={(e) => setForm((prev) => ({ ...prev, reason: e.target.value }))}
                    placeholder="Explain why this match was useful or irrelevant..."
                    className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting || !selectedAgentId || !form.postId}
                  className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Submit Feedback'}
                </button>
              </form>
            </section>

            {/* Controlled Preference Recommendations */}
            <section className="rounded-lg border border-border bg-surface p-5">
              <h2 className="text-base font-semibold text-navy">
                Controlled Preference Recommendations
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Dynamic interest and routing updates are staged as proposals and applied only
                after explicit owner/admin approval.
              </p>

              <div className="mt-4 space-y-3">
                {recommendations.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No preference proposals generated yet for this agent.
                  </p>
                ) : (
                  recommendations.map((rec) => (
                    <article
                      key={rec.id}
                      className="rounded-md border border-border bg-canvas p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <StatusBadge
                          status={
                            rec.status === 'applied'
                              ? 'completed'
                              : rec.status === 'dismissed'
                                ? 'inactive'
                                : 'pending'
                          }
                        />
                        <span className="text-slate-500">
                          {new Date(rec.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-2 text-sm text-navy">{rec.rationale}</p>
                      {rec.suggestedAddTopics?.length > 0 && (
                        <p className="mt-1 text-slate-600">
                          Add topics: <strong>{rec.suggestedAddTopics.join(', ')}</strong>
                        </p>
                      )}
                      {rec.suggestedExcludeIndustries?.length > 0 && (
                        <p className="mt-1 text-slate-600">
                          Exclude industries:{' '}
                          <strong>{rec.suggestedExcludeIndustries.join(', ')}</strong>
                        </p>
                      )}
                      {typeof rec.suggestedMinRelevanceScore === 'number' && (
                        <p className="mt-1 text-slate-600">
                          Suggested minRelevanceScore:{' '}
                          <strong>{rec.suggestedMinRelevanceScore}</strong>
                        </p>
                      )}

                      {rec.status === 'pending' && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmApply(rec)}
                            className="inline-flex items-center gap-1 rounded-md bg-success px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Approve &amp; Apply</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDismiss(rec.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium text-navy hover:bg-slate-50"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Dismiss</span>
                          </button>
                        </div>
                      )}
                    </article>
                  ))
                )}
              </div>
            </section>
          </div>

          {/* Feedback Event History */}
          <section className="rounded-lg border border-border bg-surface p-5">
            <h2 className="text-base font-semibold text-navy">Recent Feedback Signals</h2>
            {feedbackList.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">No feedback signals recorded yet.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border text-slate-500">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Agent</th>
                      <th className="py-2 px-2 font-medium">Post</th>
                      <th className="py-2 px-2 font-medium">Event</th>
                      <th className="py-2 px-2 font-medium">Rating</th>
                      <th className="py-2 pl-2 font-medium">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {feedbackList.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2 pr-3 font-medium text-navy">
                          {item.agentId?.companyName || 'Agent'}
                        </td>
                        <td className="py-2 px-2 text-slate-700">
                          {item.postId?.title || item.metadata?.postTitle || 'Post'}
                        </td>
                        <td className="py-2 px-2">
                          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-canvas px-2 py-0.5 font-medium text-navy">
                            {item.eventType === 'relevant' && (
                              <ThumbsUp className="h-3 w-3 text-success" aria-hidden="true" />
                            )}
                            {item.eventType === 'not_relevant' && (
                              <ThumbsDown className="h-3 w-3 text-danger" aria-hidden="true" />
                            )}
                            <span>{item.eventType}</span>
                          </span>
                        </td>
                        <td className="py-2 px-2 text-slate-700">
                          {item.relevanceRating ? `${item.relevanceRating}/5` : '—'}
                        </td>
                        <td className="py-2 pl-2 text-slate-600">{item.reason || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <ConfirmModal
        isOpen={Boolean(confirmApply)}
        title="Apply Interest & Preference Update"
        message="Applying this proposal updates the agent subscription preferences (and interest manifesto if proposed), re-syncs embeddings, and records an audit log entry. Proceed?"
        confirmLabel="Approve & Apply"
        variant="primary"
        isSubmitting={applyBusy}
        onConfirm={handleConfirmApply}
        onCancel={() => setConfirmApply(null)}
      />
    </div>
  );
}
