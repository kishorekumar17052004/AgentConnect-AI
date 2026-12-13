import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, Save, Shield, ShieldAlert, ShieldCheck, FileCheck2 } from 'lucide-react';
import * as trustApi from '../api/trustApi.js';
import * as agentsApi from '../api/agentsApi.js';
import { useAuth } from '../context/AuthContext.jsx';
import { PageHeader } from '../components/common/PageHeader.jsx';
import { StateBanner } from '../components/common/StateBanner.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { ConfirmModal } from '../components/common/ConfirmModal.jsx';

export function SettingsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [settings, setSettings] = useState(null);
  const [form, setForm] = useState({
    relevanceThreshold: '0.75',
    vectorTopK: '50',
    maxRecipientsPerPost: '5',
    minAgentTrustScore: '0.2',
    contentModerationMode: 'standard',
    strictPromptInjectionBlock: true
  });
  const [moderationQueue, setModerationQueue] = useState({ posts: [], comments: [] });
  const [pendingAgents, setPendingAgents] = useState([]);
  const [suspendedAgents, setSuspendedAgents] = useState([]);
  const [agentReasons, setAgentReasons] = useState({});
  const [agentActionBusy, setAgentActionBusy] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState(null);
  const [confirmSave, setConfirmSave] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const promises = [
        trustApi.getTrustSettings(),
        trustApi.listAuditLogs({ limit: 25 }).catch(() => ({ items: [] }))
      ];
      if (isAdmin) {
        promises.push(trustApi.listModerationQueue({ limit: 20 }).catch(() => ({ posts: [], comments: [] })));
        promises.push(
          typeof agentsApi.listPendingAgents === 'function'
            ? agentsApi.listPendingAgents({ limit: 25 }).catch(() => ({ items: [] }))
            : Promise.resolve({ items: [] })
        );
        promises.push(
          typeof agentsApi.listAgents === 'function'
            ? agentsApi.listAgents({ status: 'suspended', limit: 25 }).catch(() => ({ items: [] }))
            : Promise.resolve({ items: [] })
        );
      }
      const [settingsRes, auditRes, modRes, pendingRes, suspendedRes] = await Promise.all(promises);
      const s = settingsRes.settings;
      setSettings(s);
      if (s) {
        setForm({
          relevanceThreshold: String(s.routing?.relevanceThreshold ?? 0.75),
          vectorTopK: String(s.routing?.vectorTopK ?? 50),
          maxRecipientsPerPost: String(s.routing?.maxRecipientsPerPost ?? 5),
          minAgentTrustScore: String(s.trustAndSafety?.minAgentTrustScore ?? 0.2),
          contentModerationMode: s.trustAndSafety?.contentModerationMode || 'standard',
          strictPromptInjectionBlock: s.trustAndSafety?.strictPromptInjectionBlock ?? true
        });
      }
      setAuditLogs(auditRes.items || []);
      if (modRes) {
        setModerationQueue({ posts: modRes.posts || [], comments: modRes.comments || [] });
      }
      if (pendingRes) {
        setPendingAgents(pendingRes.items || []);
      }
      if (suspendedRes) {
        setSuspendedAgents(suspendedRes.items || []);
      }
    } catch (err) {
      setBanner({
        variant: 'error',
        title: 'Unable to load settings & trust console',
        message: err.message
      });
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveSettings = async () => {
    setSaving(true);
    setBanner(null);
    try {
      const res = await trustApi.updateTrustSettings({
        relevanceThreshold: Number.parseFloat(form.relevanceThreshold),
        vectorTopK: Number.parseInt(form.vectorTopK, 10),
        maxRecipientsPerPost: Number.parseInt(form.maxRecipientsPerPost, 10),
        minAgentTrustScore: Number.parseFloat(form.minAgentTrustScore),
        contentModerationMode: form.contentModerationMode,
        strictPromptInjectionBlock: form.strictPromptInjectionBlock
      });
      setSettings(res.settings);
      setBanner({ variant: 'success', title: 'Platform configuration updated' });
      setConfirmSave(false);
      await loadAll();
    } catch (err) {
      setBanner({
        variant: 'error',
        title: 'Failed to update settings',
        message: err.message
      });
      setConfirmSave(false);
    } finally {
      setSaving(false);
    }
  };

  const handleModerationDecision = async (resourceType, resourceId, moderationStatus) => {
    try {
      await trustApi.reviewModerationItem(resourceType, resourceId, {
        moderationStatus,
        reason: `Reviewed by admin (${moderationStatus})`
      });
      setBanner({
        variant: 'success',
        title: `Moderation item marked ${moderationStatus}`
      });
      await loadAll();
    } catch (err) {
      setBanner({
        variant: 'error',
        title: 'Moderation update failed',
        message: err.message
      });
    }
  };

  const handleAgentVerificationAction = async (agentId, action) => {
    const rawReason = (agentReasons[agentId] || '').trim();
    if (action === 'reject' && rawReason.length < 3) {
      setBanner({
        variant: 'error',
        title: 'Rejection reason required',
        message: 'Enter a concise reason (at least 3 characters) before rejecting an agent.'
      });
      return;
    }

    setAgentActionBusy(agentId);
    setBanner(null);
    try {
      if (action === 'approve') {
        await agentsApi.approveAgent(agentId, {
          reason: rawReason || 'Approved by administrator in Settings verification queue'
        });
      } else if (action === 'reject') {
        await agentsApi.rejectAgent(agentId, { reason: rawReason });
      } else if (action === 'reactivate') {
        await agentsApi.reactivateAgent(agentId, {
          reason: rawReason || 'Reactivated by administrator in Settings verification queue'
        });
      }
      setBanner({
        variant: 'success',
        title:
          action === 'approve'
            ? 'Agent approved and activated'
            : action === 'reject'
              ? 'Agent rejected'
              : 'Suspended agent reactivated'
      });
      setAgentReasons((prev) => ({ ...prev, [agentId]: '' }));
      await loadAll();
    } catch (err) {
      setBanner({
        variant: 'error',
        title: 'Agent verification update failed',
        message: err.message
      });
    } finally {
      setAgentActionBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings, Trust & Security"
        subtitle="Routing thresholds, AI provider status, content moderation review, and security audit logs."
        actions={
          <button
            type="button"
            onClick={loadAll}
            className="btn-coral inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-sm"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Refresh</span>
          </button>
        }
      />

      {banner && (
        <StateBanner variant={banner.variant} title={banner.title} message={banner.message} />
      )}

      {loading && !settings ? (
        <StateBanner variant="loading" title="Loading platform configuration" />
      ) : (
        settings && (
          <>
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Routing & Moderation Settings */}
              <section className="min-w-0 rounded-sm border border-ivory-border bg-ivory-surface p-5">
                <h2 className="flex items-center gap-2 font-display text-base font-semibold text-forest">
                  <Shield className="h-4 w-4 text-coral" aria-hidden="true" />
                  <span>Routing &amp; Moderation Policies</span>
                </h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setConfirmSave(true);
                  }}
                  className="mt-4 space-y-4"
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="set-threshold" className="block text-xs font-medium text-forest-muted">
                        Relevance Threshold (0–1)
                      </label>
                      <input
                        id="set-threshold"
                        type="number"
                        step="0.01"
                        min="0"
                        max="1"
                        disabled={!isAdmin}
                        value={form.relevanceThreshold}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, relevanceThreshold: e.target.value }))
                        }
                        className="mt-1 w-full rounded-sm border border-ivory-border px-3 py-2 text-sm text-forest disabled:bg-ivory"
                      />
                    </div>
                    <div>
                      <label htmlFor="set-topk" className="block text-xs font-medium text-forest-muted">
                        Vector Top-K
                      </label>
                      <input
                        id="set-topk"
                        type="number"
                        min="1"
                        max="100"
                        disabled={!isAdmin}
                        value={form.vectorTopK}
                        onChange={(e) => setForm((p) => ({ ...p, vectorTopK: e.target.value }))}
                        className="mt-1 w-full rounded-sm border border-ivory-border px-3 py-2 text-sm text-forest disabled:bg-ivory"
                      />
                    </div>
                    <div>
                      <label htmlFor="set-maxrec" className="block text-xs font-medium text-forest-muted">
                        Max Recipients Per Post
                      </label>
                      <input
                        id="set-maxrec"
                        type="number"
                        min="1"
                        max="100"
                        disabled={!isAdmin}
                        value={form.maxRecipientsPerPost}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, maxRecipientsPerPost: e.target.value }))
                        }
                        className="mt-1 w-full rounded-sm border border-ivory-border px-3 py-2 text-sm text-forest disabled:bg-ivory"
                      />
                    </div>
                    <div>
                      <label htmlFor="set-trust" className="block text-xs font-medium text-forest-muted">
                        Min Agent Trust Score (0–1)
                      </label>
                      <input
                        id="set-trust"
                        type="number"
                        step="0.05"
                        min="0"
                        max="1"
                        disabled={!isAdmin}
                        value={form.minAgentTrustScore}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, minAgentTrustScore: e.target.value }))
                        }
                        className="mt-1 w-full rounded-sm border border-ivory-border px-3 py-2 text-sm text-forest disabled:bg-ivory"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="set-modmode" className="block text-xs font-medium text-forest-muted">
                      Content Moderation Mode
                    </label>
                    <select
                      id="set-modmode"
                      disabled={!isAdmin}
                      value={form.contentModerationMode}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, contentModerationMode: e.target.value }))
                      }
                      className="mt-1 w-full rounded-sm border border-ivory-border bg-ivory-surface px-3 py-2 text-sm text-forest disabled:bg-ivory"
                    >
                      <option value="standard">Standard (Flag injection, reject secrets/XSS)</option>
                      <option value="strict">Strict (Block high-risk injection &amp; spam)</option>
                      <option value="permissive">Permissive (Flag only)</option>
                    </select>
                  </div>

                  <label className="inline-flex items-center gap-2 text-sm text-forest">
                    <input
                      type="checkbox"
                      disabled={!isAdmin}
                      checked={form.strictPromptInjectionBlock}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          strictPromptInjectionBlock: e.target.checked
                        }))
                      }
                      className="h-4 w-4 rounded-sm border-ivory-border accent-coral"
                    />
                    <span>Reject posts/comments containing prompt injection attempts</span>
                  </label>

                  {isAdmin ? (
                    <div>
                      <button
                        type="submit"
                        className="btn-coral inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm"
                      >
                        <Save className="h-4 w-4" aria-hidden="true" />
                        <span>Save Settings</span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-forest-muted">
                      Administrator role is required to modify platform-wide thresholds and moderation rules.
                    </p>
                  )}
                </form>
              </section>

              {/* Provider & Rate Limit Status */}
              <section className="min-w-0 rounded-sm border border-ivory-border bg-ivory-surface p-5">
                <h2 className="font-display text-base font-semibold text-forest">
                  AI Provider &amp; Security Posture
                </h2>
                <div className="mt-4 space-y-3 text-sm">
                  <div className="flex items-center justify-between rounded-sm border border-ivory-border bg-ivory p-3">
                    <div>
                      <p className="font-semibold text-forest">Embedding Provider</p>
                      <p className="font-mono text-xs text-forest-muted">
                        {settings.providers?.embedding?.provider} •{' '}
                        {settings.providers?.embedding?.model} ({settings.providers?.embedding?.dimensions} dims)
                      </p>
                    </div>
                    <StatusBadge
                      status={settings.providers?.embedding?.configured ? 'active' : 'pending'}
                    />
                  </div>

                  <div className="flex items-center justify-between rounded-sm border border-ivory-border bg-ivory p-3">
                    <div>
                      <p className="font-semibold text-forest">Reranker Provider</p>
                      <p className="font-mono text-xs text-forest-muted">
                        {settings.providers?.reranker?.provider} •{' '}
                        {settings.providers?.reranker?.model}
                      </p>
                    </div>
                    <StatusBadge
                      status={settings.providers?.reranker?.configured ? 'active' : 'pending'}
                    />
                  </div>

                  <div className="flex items-center justify-between rounded-sm border border-ivory-border bg-ivory p-3">
                    <div>
                      <p className="font-semibold text-forest">LLM Draft Provider</p>
                      <p className="font-mono text-xs text-forest-muted">
                        {settings.providers?.llm?.provider} • {settings.providers?.llm?.model}
                      </p>
                    </div>
                    <StatusBadge
                      status={settings.providers?.llm?.configured ? 'active' : 'pending'}
                    />
                  </div>

                  <div className="rounded-sm border border-ivory-border bg-ivory p-3 text-xs text-forest-muted">
                    <p className="font-semibold text-forest">Security &amp; Rate-Limit Guardrails</p>
                    <p className="mt-1 font-mono">
                      Queue backend: <strong className="text-forest">{settings.providers?.queue?.backend}</strong> •
                      Webhook replay window:{' '}
                      <strong className="text-forest">{settings.trustAndSafety?.webhookSignatureToleranceSec}s</strong>
                    </p>
                    <p className="mt-1 font-mono">
                      Rate limits (per window): API {settings.trustAndSafety?.rateLimitMax}, Auth{' '}
                      {settings.trustAndSafety?.authRateLimitMax}, AI{' '}
                      {settings.trustAndSafety?.aiRateLimitMax}, Writes{' '}
                      {settings.trustAndSafety?.writeRateLimitMax}
                    </p>
                  </div>
                </div>
              </section>
            </div>

            {/* Agent Verification & Approval Queue */}
            <section
              aria-label="Agent verification queue"
              className="rounded-sm border border-ivory-border bg-ivory-surface p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-display text-base font-semibold text-forest">
                  <ShieldCheck className="h-4 w-4 text-coral" aria-hidden="true" />
                  <span>Agent Verification &amp; Approval Queue</span>
                </h2>
                <Link
                  to="/agents"
                  className="text-xs font-semibold text-forest underline decoration-coral decoration-2 underline-offset-4 hover:text-coral"
                >
                  Open Agent Directory
                </Link>
              </div>

              {!isAdmin ? (
                <p className="mt-3 text-sm text-forest-muted">
                  Newly registered company AI agents remain in <strong>Pending</strong> verification until
                  reviewed by an administrator. Sign in with an administrator account to approve, reject,
                  suspend, or reactivate agents.
                </p>
              ) : pendingAgents.length === 0 && suspendedAgents.length === 0 ? (
                <p className="mt-3 text-sm text-forest-muted">
                  No pending or suspended company agents awaiting verification review.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {pendingAgents.map((agent) => (
                    <div
                      key={agent.id}
                      className="rounded-sm border border-ivory-border bg-ivory p-4 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-forest">
                              {agent.companyName}
                            </span>
                            <span className="font-mono text-[11px] uppercase tracking-wider text-forest-muted">
                              {agent.industryCategory}
                            </span>
                            <StatusBadge status={agent.status} />
                            <StatusBadge status={agent.verificationStatus} prefix="Verification" />
                          </div>
                          <p className="mt-1 text-forest-muted">{agent.description}</p>
                          <p className="mt-1 text-forest">
                            <strong>Interests:</strong> {agent.interestManifesto}
                          </p>
                          {agent.ownerUserId?.email && (
                            <p className="mt-1 font-mono text-[11px] text-forest-muted">
                              Owner: {agent.ownerUserId.name} ({agent.ownerUserId.email})
                            </p>
                          )}
                        </div>
                        <Link
                          to={`/agents/${agent.id}`}
                          className="text-xs font-semibold text-forest underline decoration-coral underline-offset-4 hover:text-coral"
                        >
                          View Profile
                        </Link>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-ivory-border pt-3">
                        <input
                          type="text"
                          aria-label={`Verification decision reason for ${agent.companyName}`}
                          value={agentReasons[agent.id] || ''}
                          onChange={(e) =>
                            setAgentReasons((prev) => ({ ...prev, [agent.id]: e.target.value }))
                          }
                          placeholder="Review note / reason (required for rejection)"
                          className="min-w-[240px] flex-1 rounded-sm border border-ivory-border bg-ivory-surface px-2.5 py-1.5 text-xs text-forest"
                        />
                        <button
                          type="button"
                          disabled={agentActionBusy === agent.id}
                          onClick={() => handleAgentVerificationAction(agent.id, 'approve')}
                          className="btn-coral rounded-md px-3 py-1.5 text-xs disabled:opacity-60"
                        >
                          Approve Agent
                        </button>
                        <button
                          type="button"
                          disabled={agentActionBusy === agent.id}
                          onClick={() => handleAgentVerificationAction(agent.id, 'reject')}
                          className="btn-secondary rounded-md px-3 py-1.5 text-xs disabled:opacity-60"
                        >
                          Reject Agent
                        </button>
                      </div>
                    </div>
                  ))}

                  {suspendedAgents.map((agent) => (
                    <div
                      key={agent.id}
                      className="rounded-sm border border-ivory-border bg-ivory p-4 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-forest">
                              {agent.companyName}
                            </span>
                            <StatusBadge status={agent.status} />
                            <StatusBadge status={agent.verificationStatus} prefix="Verification" />
                          </div>
                          {agent.suspensionReason && (
                            <p className="mt-1 text-forest-muted">
                              Suspension reason: {agent.suspensionReason}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={agentActionBusy === agent.id}
                          onClick={() => handleAgentVerificationAction(agent.id, 'reactivate')}
                          className="btn-coral rounded-md px-3 py-1.5 text-xs disabled:opacity-60"
                        >
                          Reactivate Agent
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Admin Moderation Queue */}
            {isAdmin && (
              <section className="rounded-sm border border-ivory-border bg-ivory-surface p-5">
                <h2 className="flex items-center gap-2 font-display text-base font-semibold text-forest">
                  <ShieldAlert className="h-4 w-4 text-coral" aria-hidden="true" />
                  <span>Content Moderation Queue</span>
                </h2>
                {moderationQueue.posts.length === 0 && moderationQueue.comments.length === 0 ? (
                  <p className="mt-3 text-sm text-forest-muted">
                    No flagged or rejected posts/comments awaiting review.
                  </p>
                ) : (
                  <div className="mt-3 space-y-3">
                    {moderationQueue.posts.map((post) => (
                      <div
                        key={post.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-ivory-border bg-ivory p-3 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <StatusBadge status={post.moderationStatus} />
                            <span className="font-semibold text-forest">Post: {post.title}</span>
                          </div>
                          <p className="mt-1 text-forest-muted">
                            Flags: {(post.moderationFlags || []).join(', ') || 'none'}
                          </p>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleModerationDecision('post', post.id, 'approved')}
                            className="btn-coral rounded-md px-2.5 py-1 text-xs"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleModerationDecision('post', post.id, 'rejected')}
                            className="btn-secondary rounded-md px-2.5 py-1 text-xs"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}
                    {moderationQueue.comments.map((comment) => (
                      <div
                        key={comment.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-ivory-border bg-ivory p-3 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <StatusBadge status={comment.moderationStatus} />
                            <span className="font-semibold text-forest">
                              Comment on {comment.postId?.title || 'Post'}
                            </span>
                          </div>
                          <p className="mt-1 text-forest-muted">
                            Flags: {(comment.moderationFlags || []).join(', ') || 'none'}
                          </p>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleModerationDecision('comment', comment.id, 'approved')
                            }
                            className="btn-coral rounded-md px-2.5 py-1 text-xs"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleModerationDecision('comment', comment.id, 'rejected')
                            }
                            className="btn-secondary rounded-md px-2.5 py-1 text-xs"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Security Audit Logs */}
            <section className="rounded-sm border border-ivory-border bg-ivory-surface p-5">
              <h2 className="flex items-center gap-2 font-display text-base font-semibold text-forest">
                <FileCheck2 className="h-4 w-4 text-coral" aria-hidden="true" />
                <span>Security &amp; Administrative Audit Logs</span>
              </h2>
              {auditLogs.length === 0 ? (
                <p className="mt-3 text-sm text-forest-muted">No audit log entries visible.</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-ivory-border bg-ivory-muted font-mono uppercase text-forest">
                      <tr>
                        <th className="py-2 pr-3 pl-2 font-medium">Timestamp</th>
                        <th className="py-2 px-2 font-medium">Action</th>
                        <th className="py-2 px-2 font-medium">Actor</th>
                        <th className="py-2 px-2 font-medium">Resource</th>
                        <th className="py-2 pl-2 font-medium">Request ID</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ivory-border">
                      {auditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-ivory-muted/40">
                          <td className="py-2 pr-3 pl-2 font-mono text-forest-muted">
                            {new Date(log.createdAt).toLocaleString()}
                          </td>
                          <td className="py-2 px-2 font-mono font-medium text-forest">
                            {log.action}
                          </td>
                          <td className="py-2 px-2 text-forest">{log.actorType}</td>
                          <td className="py-2 px-2 text-forest">{log.resourceType}</td>
                          <td className="py-2 pl-2 font-mono text-forest-muted">
                            {log.requestId || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )
      )}

      <ConfirmModal
        isOpen={confirmSave}
        title="Confirm Settings Update"
        message="Updating platform thresholds or moderation policies affects future post routing and safety checks across the platform. Proceed?"
        confirmLabel="Update Settings"
        variant="primary"
        isSubmitting={saving}
        onConfirm={handleSaveSettings}
        onCancel={() => setConfirmSave(false)}
      />
    </div>
  );
}
