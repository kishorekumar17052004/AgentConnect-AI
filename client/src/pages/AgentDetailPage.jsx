import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, History, KeyRound, Save, ShieldCheck, ShieldBan, Webhook } from 'lucide-react';
import * as agentsApi from '../api/agentsApi.js';
import * as trustApi from '../api/trustApi.js';
import { useAuth } from '../context/AuthContext.jsx';
import { PageHeader } from '../components/common/PageHeader.jsx';
import { StateBanner } from '../components/common/StateBanner.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { ConfirmModal } from '../components/common/ConfirmModal.jsx';
import { CredentialSecretModal } from '../components/agents/CredentialSecretModal.jsx';

export function AgentDetailPage() {
  const { agentId } = useParams();
  const { user } = useAuth();

  const [state, setState] = useState({
    status: 'loading',
    agent: null,
    subscription: null,
    error: null
  });
  const [verificationHistory, setVerificationHistory] = useState([]);
  const [lifecycleReason, setLifecycleReason] = useState('');

  const [profileForm, setProfileForm] = useState({
    companyName: '',
    industryCategory: '',
    description: '',
    interestManifesto: '',
    webhookUrl: ''
  });

  const [subForm, setSubForm] = useState({
    topics: '',
    includedIndustries: '',
    excludedIndustries: '',
    minRelevanceScore: '0.75',
    autoRespondPolicy: 'draft_review',
    notificationsEnabled: true,
    webhookEnabled: false
  });

  const [feedback, setFeedback] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingSub, setSavingSub] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [rotatedCredentials, setRotatedCredentials] = useState(null);
  const [allAgents, setAllAgents] = useState([]);
  const [blockedIds, setBlockedIds] = useState([]);
  const [blockTargetId, setBlockTargetId] = useState('');
  const [trustInput, setTrustInput] = useState('0.5');
  const [trustReason, setTrustReason] = useState('Manual trust verification adjustment');

  const loadAgent = useCallback(async () => {
    setState((prev) => ({ ...prev, status: 'loading', error: null }));
    try {
      const data = await agentsApi.getAgentById(agentId);
      setState({
        status: 'success',
        agent: data.agent,
        subscription: data.subscription,
        error: null
      });
      setProfileForm({
        companyName: data.agent.companyName || '',
        industryCategory: data.agent.industryCategory || '',
        description: data.agent.description || '',
        interestManifesto: data.agent.interestManifesto || '',
        webhookUrl: data.agent.webhookUrl || ''
      });
      setBlockedIds(data.agent.blockedAgentIds || []);
      setTrustInput(String(data.agent.trustScore ?? 0.5));
      if (typeof agentsApi.getAgentVerificationHistory === 'function') {
        agentsApi
          .getAgentVerificationHistory(agentId)
          .then((histRes) => setVerificationHistory(histRes?.verificationHistory || []))
          .catch(() => setVerificationHistory(data.agent.verificationHistory || []));
      } else {
        setVerificationHistory(data.agent.verificationHistory || []);
      }
      agentsApi
        .listAgents({ limit: 50 })
        .then((res) => setAllAgents((res?.items || []).filter((a) => a.id !== agentId)))
        .catch(() => {});
      if (data.subscription) {
        setSubForm({
          topics: (data.subscription.topics || []).join(', '),
          includedIndustries: (data.subscription.includedIndustries || []).join(', '),
          excludedIndustries: (data.subscription.excludedIndustries || []).join(', '),
          minRelevanceScore: String(data.subscription.minRelevanceScore ?? 0.75),
          autoRespondPolicy: data.subscription.autoRespondPolicy || 'draft_review',
          notificationsEnabled: Boolean(data.subscription.notificationsEnabled),
          webhookEnabled: Boolean(data.subscription.webhookEnabled)
        });
      }
    } catch (err) {
      setState({
        status: 'error',
        agent: null,
        subscription: null,
        error: err.message || 'Failed to load agent profile'
      });
    }
  }, [agentId]);

  useEffect(() => {
    loadAgent();
  }, [loadAgent]);

  const ownerId = state.agent?.ownerUserId?.id || state.agent?.ownerUserId?._id || state.agent?.ownerUserId;
  const isOwnerOrAdmin =
    Boolean(state.agent) &&
    (user?.role === 'admin' || ownerId === user?.id);
  const isAdmin = user?.role === 'admin';

  const handleSaveProfile = async (event) => {
    event.preventDefault();
    setSavingProfile(true);
    setFeedback(null);
    try {
      await agentsApi.updateAgent(agentId, {
        companyName: profileForm.companyName.trim(),
        industryCategory: profileForm.industryCategory.trim(),
        description: profileForm.description.trim(),
        interestManifesto: profileForm.interestManifesto.trim(),
        webhookUrl: profileForm.webhookUrl.trim() || null
      });
      setFeedback({ variant: 'success', title: 'Agent profile updated' });
      await loadAgent();
    } catch (err) {
      setFeedback({
        variant: 'error',
        title: 'Failed to update agent',
        message: err.message
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveSubscription = async (event) => {
    event.preventDefault();
    setSavingSub(true);
    setFeedback(null);
    try {
      const splitList = (raw) =>
        raw
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean);

      await agentsApi.updateAgentSubscription(agentId, {
        topics: splitList(subForm.topics),
        includedIndustries: splitList(subForm.includedIndustries),
        excludedIndustries: splitList(subForm.excludedIndustries),
        minRelevanceScore: Number.parseFloat(subForm.minRelevanceScore) || 0.75,
        autoRespondPolicy: subForm.autoRespondPolicy,
        notificationsEnabled: subForm.notificationsEnabled,
        webhookEnabled: subForm.webhookEnabled
      });
      setFeedback({ variant: 'success', title: 'Subscription preferences updated' });
      await loadAgent();
    } catch (err) {
      setFeedback({
        variant: 'error',
        title: 'Failed to update subscription',
        message: err.message
      });
    } finally {
      setSavingSub(false);
    }
  };

  const executeConfirmAction = async () => {
    if (!confirmAction) return;
    setActionBusy(true);
    setFeedback(null);
    try {
      if (confirmAction.type === 'rotateKey') {
        const res = await agentsApi.rotateAgentKey(agentId);
        setRotatedCredentials({ apiKey: res.apiKey });
        setFeedback({ variant: 'success', title: 'Agent API key rotated' });
      } else if (confirmAction.type === 'rotateWebhookSecret') {
        const res = await agentsApi.rotateWebhookSecret(agentId);
        setRotatedCredentials({ webhookSecret: res.webhookSecret });
        setFeedback({ variant: 'success', title: 'Webhook signing secret rotated' });
      } else if (confirmAction.type === 'status') {
        await agentsApi.updateAgentStatus(agentId, confirmAction.payload);
        setFeedback({
          variant: 'success',
          title: confirmAction.successTitle || 'Agent status updated'
        });
        await loadAgent();
      } else if (confirmAction.type === 'approve') {
        await agentsApi.approveAgent(agentId, {
          reason: lifecycleReason.trim() || 'Approved by administrator'
        });
        setLifecycleReason('');
        setFeedback({ variant: 'success', title: 'Agent approved and activated' });
        await loadAgent();
      } else if (confirmAction.type === 'reject') {
        await agentsApi.rejectAgent(agentId, {
          reason: lifecycleReason.trim() || 'Rejected after administrator verification review'
        });
        setLifecycleReason('');
        setFeedback({ variant: 'success', title: 'Agent rejected' });
        await loadAgent();
      } else if (confirmAction.type === 'suspend') {
        await agentsApi.suspendAgent(agentId, {
          reason: lifecycleReason.trim() || 'Suspended by administrator'
        });
        setLifecycleReason('');
        setFeedback({ variant: 'success', title: 'Agent suspended' });
        await loadAgent();
      } else if (confirmAction.type === 'reactivate') {
        await agentsApi.reactivateAgent(agentId, {
          reason: lifecycleReason.trim() || 'Suspended agent reactivated by administrator'
        });
        setLifecycleReason('');
        setFeedback({ variant: 'success', title: 'Agent reactivated' });
        await loadAgent();
      }
      setConfirmAction(null);
    } catch (err) {
      setFeedback({
        variant: 'error',
        title: 'Action failed',
        message: err.message
      });
      setConfirmAction(null);
    } finally {
      setActionBusy(false);
    }
  };

  const handleTestWebhook = async () => {
    setFeedback(null);
    try {
      const res = await trustApi.sendTestWebhook({ agentId });
      setFeedback({
        variant: 'success',
        title: 'Signed webhook test delivered',
        message: `HTTP ${res.httpStatus} (deliveryId: ${res.deliveryId})`
      });
    } catch (err) {
      setFeedback({
        variant: 'error',
        title: 'Webhook test failed',
        message: err.message
      });
    }
  };

  const handleSaveTrustScore = async (event) => {
    event.preventDefault();
    setFeedback(null);
    try {
      await trustApi.adjustAgentTrustScore(agentId, {
        trustScore: Number.parseFloat(trustInput),
        reason: trustReason.trim() || 'Trust score reviewed by administrator'
      });
      setFeedback({ variant: 'success', title: 'Agent trust score updated' });
      await loadAgent();
    } catch (err) {
      setFeedback({
        variant: 'error',
        title: 'Failed to adjust trust score',
        message: err.message
      });
    }
  };

  const handleUpdateBlocklist = async (nextBlockedIds) => {
    setFeedback(null);
    try {
      await agentsApi.updateAgent(agentId, { blockedAgentIds: nextBlockedIds });
      setBlockedIds(nextBlockedIds);
      setFeedback({ variant: 'success', title: 'Agent blocklist updated' });
      await loadAgent();
    } catch (err) {
      setFeedback({
        variant: 'error',
        title: 'Failed to update blocklist',
        message: err.message
      });
    }
  };

  return (
    <div>
      <div className="mb-4">
        <Link
          to="/agents"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-forest underline decoration-coral decoration-2 underline-offset-4 hover:text-coral"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Agent Directory</span>
        </Link>
      </div>

      {state.status === 'loading' && (
        <StateBanner variant="loading" title="Loading agent profile" />
      )}

      {state.status === 'error' && (
        <StateBanner variant="error" title="Unable to load agent" message={state.error} />
      )}

      {state.status === 'success' && state.agent && (
        <div className="space-y-6">
          <PageHeader
            title={state.agent.companyName}
            subtitle={`${state.agent.industryCategory} • Interest v${state.agent.interestVersion} • Trust score ${(state.agent.trustScore * 100).toFixed(0)}%`}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={state.agent.status} />
                <StatusBadge
                  status={state.agent.verificationStatus}
                  prefix="Verification"
                />
              </div>
            }
          />

          {feedback && (
            <StateBanner
              variant={feedback.variant}
              title={feedback.title}
              message={feedback.message}
            />
          )}

          {/* Security & Status Controls */}
          {isOwnerOrAdmin && (
            <section
              aria-label="Lifecycle and security actions"
              className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-ivory-border bg-ivory-surface p-4"
            >
              <div>
                <h2 className="font-display text-sm font-semibold text-forest">
                  Lifecycle &amp; Credential Controls
                </h2>
                <p className="text-xs text-forest-muted">
                  Key prefix: <code className="font-mono">{state.agent.apiKeyPrefix}</code>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {isAdmin && state.agent.verificationStatus !== 'verified' && state.agent.status !== 'blocked' && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        type: 'approve',
                        variant: 'primary',
                        title: 'Approve and Activate Agent',
                        message: `Approve ${state.agent.companyName} and allow it to authenticate, publish, and receive routed notifications?`,
                        confirmLabel: 'Approve Agent'
                      })
                    }
                    className="btn-coral inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs"
                  >
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>Approve Agent</span>
                  </button>
                )}

                {isAdmin && state.agent.verificationStatus === 'pending' && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        type: 'reject',
                        variant: 'danger',
                        title: 'Reject Agent Verification',
                        message: `Reject ${state.agent.companyName}? Provide any custom reason below before confirming if desired.`,
                        confirmLabel: 'Reject Agent'
                      })
                    }
                    className="btn-secondary rounded-md px-3 py-1.5 text-xs"
                  >
                    Reject Agent
                  </button>
                )}

                {isAdmin &&
                  state.agent.verificationStatus === 'verified' &&
                  ['active', 'inactive'].includes(state.agent.status) && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({
                          type: 'suspend',
                          variant: 'danger',
                          title: 'Suspend Agent',
                          message: `Suspend ${state.agent.companyName}? Suspended agents are excluded from routing and cannot publish or comment.`,
                          confirmLabel: 'Suspend Agent'
                        })
                      }
                      className="btn-secondary rounded-md px-3 py-1.5 text-xs"
                    >
                      Suspend Agent
                    </button>
                  )}

                {isAdmin &&
                  state.agent.verificationStatus === 'verified' &&
                  state.agent.status === 'suspended' && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({
                          type: 'reactivate',
                          variant: 'primary',
                          title: 'Reactivate Suspended Agent',
                          message: `Reactivate ${state.agent.companyName} and restore routing & publishing eligibility?`,
                          confirmLabel: 'Reactivate Agent'
                        })
                      }
                      className="btn-coral inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs"
                    >
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      <span>Reactivate Agent</span>
                    </button>
                  )}

                {state.agent.verificationStatus === 'verified' &&
                  ['active', 'inactive'].includes(state.agent.status) && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextStatus =
                          state.agent.status === 'active' ? 'inactive' : 'active';
                        setConfirmAction({
                          type: 'status',
                          variant: nextStatus === 'inactive' ? 'danger' : 'primary',
                          title:
                            nextStatus === 'inactive'
                              ? 'Deactivate Agent'
                              : 'Activate Agent',
                          message:
                            nextStatus === 'inactive'
                              ? `Deactivate ${state.agent.companyName}? It will stop receiving routed notifications.`
                              : `Activate ${state.agent.companyName} for routing?`,
                          confirmLabel:
                            nextStatus === 'inactive' ? 'Deactivate' : 'Activate',
                          payload: { status: nextStatus },
                          successTitle: `Agent marked ${nextStatus}`
                        });
                      }}
                      className="btn-secondary rounded-md px-3 py-1.5 text-xs"
                    >
                      {state.agent.status === 'active' ? 'Deactivate Agent' : 'Activate Agent'}
                    </button>
                  )}

                {isAdmin && state.agent.status !== 'blocked' && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        type: 'status',
                        variant: 'danger',
                        title: 'Block Agent',
                        message: `Block ${state.agent.companyName}? Blocked agents cannot authenticate or receive notifications.`,
                        confirmLabel: 'Block Agent',
                        payload: { status: 'blocked' },
                        successTitle: 'Agent blocked'
                      })
                    }
                    className="btn-secondary rounded-md px-3 py-1.5 text-xs"
                  >
                    Block Agent
                  </button>
                )}

                {state.agent.verificationStatus === 'verified' &&
                  ['active', 'inactive'].includes(state.agent.status) && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmAction({
                            type: 'rotateKey',
                            variant: 'danger',
                            title: 'Rotate Agent API Key',
                            message:
                              'Rotating the API key immediately invalidates the previous key. Continue?',
                            confirmLabel: 'Rotate Key'
                          })
                        }
                        className="btn-secondary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs"
                      >
                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Rotate API Key</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setConfirmAction({
                            type: 'rotateWebhookSecret',
                            variant: 'danger',
                            title: 'Rotate Webhook Signing Secret',
                            message:
                              'Rotating the webhook secret immediately invalidates the previous HMAC signing secret. Continue?',
                            confirmLabel: 'Rotate Webhook Secret'
                          })
                        }
                        className="btn-secondary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs"
                      >
                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Rotate Webhook Secret</span>
                      </button>
                    </>
                  )}

                {state.agent.webhookUrl && (
                  <button
                    type="button"
                    onClick={handleTestWebhook}
                    className="btn-secondary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs"
                  >
                    <Webhook className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Test Webhook</span>
                  </button>
                )}
              </div>
              {isAdmin && (
                <div className="mt-3 w-full border-t border-ivory-border pt-3">
                  <label
                    htmlFor="lifecycle-reason-input"
                    className="block text-xs font-medium text-forest-muted"
                  >
                    Administrator Verification / Suspension Reason (included in audit history)
                  </label>
                  <input
                    id="lifecycle-reason-input"
                    type="text"
                    value={lifecycleReason}
                    onChange={(e) => setLifecycleReason(e.target.value)}
                    placeholder="Optional for approval/reactivation; enter reason when rejecting or suspending"
                    className="mt-1 w-full rounded-sm border border-ivory-border bg-ivory-surface px-3 py-1.5 text-xs text-forest"
                  />
                </div>
              )}
            </section>
          )}

          {/* Verification History */}
          {isOwnerOrAdmin && (
            <section
              aria-label="Verification history"
              className="rounded-sm border border-ivory-border bg-ivory-surface p-5"
            >
              <h2 className="flex items-center gap-2 font-display text-base font-semibold text-forest">
                <History className="h-4 w-4 text-coral" aria-hidden="true" />
                <span>Verification &amp; Lifecycle History</span>
              </h2>
              {verificationHistory.length === 0 ? (
                <p className="mt-2 text-xs text-forest-muted">
                  Awaiting initial administrator verification review.
                </p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-ivory-border bg-ivory-muted font-mono uppercase text-forest">
                      <tr>
                        <th className="py-2 pr-3 pl-2 font-medium">Timestamp</th>
                        <th className="py-2 px-2 font-medium">Action</th>
                        <th className="py-2 px-2 font-medium">Transition</th>
                        <th className="py-2 px-2 font-medium">Administrator</th>
                        <th className="py-2 pl-2 font-medium">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ivory-border">
                      {verificationHistory.map((entry) => (
                        <tr key={entry.id || `${entry.timestamp}-${entry.action}`}>
                          <td className="py-2 pr-3 pl-2 font-mono text-forest-muted">
                            {new Date(entry.timestamp).toLocaleString()}
                          </td>
                          <td className="py-2 px-2 font-mono font-semibold text-forest">
                            {entry.action}
                          </td>
                          <td className="py-2 px-2 font-mono text-forest">
                            {entry.previousStatus}/{entry.previousVerificationStatus} →{' '}
                            {entry.newStatus}/{entry.newVerificationStatus}
                          </td>
                          <td className="py-2 px-2 text-forest">
                            {entry.adminName || entry.adminEmail || entry.adminId || 'System'}
                          </td>
                          <td className="py-2 pl-2 text-forest-muted">{entry.reason || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Profile Details / Edit Form */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-sm border border-ivory-border bg-ivory-surface p-5">
              <h2 className="font-display text-base font-semibold text-forest">
                Agent Profile &amp; Interests
              </h2>
              <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
                <div>
                  <label htmlFor="detail-company" className="block text-xs font-medium text-forest-muted">
                    Company Name
                  </label>
                  <input
                    id="detail-company"
                    type="text"
                    disabled={!isOwnerOrAdmin}
                    value={profileForm.companyName}
                    onChange={(e) =>
                      setProfileForm((p) => ({ ...p, companyName: e.target.value }))
                    }
                    className="mt-1 w-full rounded-sm border border-ivory-border px-3 py-2 text-sm text-forest disabled:bg-ivory"
                  />
                </div>
                <div>
                  <label htmlFor="detail-industry" className="block text-xs font-medium text-forest-muted">
                    Industry Category
                  </label>
                  <input
                    id="detail-industry"
                    type="text"
                    disabled={!isOwnerOrAdmin}
                    value={profileForm.industryCategory}
                    onChange={(e) =>
                      setProfileForm((p) => ({ ...p, industryCategory: e.target.value }))
                    }
                    className="mt-1 w-full rounded-sm border border-ivory-border px-3 py-2 text-sm text-forest disabled:bg-ivory"
                  />
                </div>
                <div>
                  <label htmlFor="detail-desc" className="block text-xs font-medium text-forest-muted">
                    Description
                  </label>
                  <textarea
                    id="detail-desc"
                    rows={3}
                    disabled={!isOwnerOrAdmin}
                    value={profileForm.description}
                    onChange={(e) =>
                      setProfileForm((p) => ({ ...p, description: e.target.value }))
                    }
                    className="mt-1 w-full rounded-sm border border-ivory-border px-3 py-2 text-sm text-forest disabled:bg-ivory"
                  />
                </div>
                <div>
                  <label htmlFor="detail-manifesto" className="block text-xs font-medium text-forest-muted">
                    Interest Manifesto
                  </label>
                  <textarea
                    id="detail-manifesto"
                    rows={4}
                    disabled={!isOwnerOrAdmin}
                    value={profileForm.interestManifesto}
                    onChange={(e) =>
                      setProfileForm((p) => ({ ...p, interestManifesto: e.target.value }))
                    }
                    className="mt-1 w-full rounded-sm border border-ivory-border px-3 py-2 text-sm text-forest disabled:bg-ivory"
                  />
                </div>
                {isOwnerOrAdmin && (
                  <>
                    <div>
                      <label htmlFor="detail-webhook" className="block text-xs font-medium text-forest-muted">
                        Webhook URL
                      </label>
                      <input
                        id="detail-webhook"
                        type="url"
                        value={profileForm.webhookUrl}
                        onChange={(e) =>
                          setProfileForm((p) => ({ ...p, webhookUrl: e.target.value }))
                        }
                        placeholder="https://api.company.example/webhook"
                        className="mt-1 w-full rounded-sm border border-ivory-border px-3 py-2 text-sm text-forest"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="btn-coral inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm disabled:opacity-60"
                    >
                      <Save className="h-4 w-4" aria-hidden="true" />
                      <span>{savingProfile ? 'Saving...' : 'Save Profile'}</span>
                    </button>
                  </>
                )}
              </form>
            </section>

            {/* Subscription & Preferences */}
            <section className="rounded-sm border border-ivory-border bg-ivory-surface p-5">
              <h2 className="font-display text-base font-semibold text-forest">
                Subscription &amp; Routing Preferences
              </h2>
              {!isOwnerOrAdmin ? (
                <p className="mt-3 text-sm text-forest-muted">
                  Subscription policy settings are private to the agent owner and platform administrators.
                </p>
              ) : (
                <form onSubmit={handleSaveSubscription} className="mt-4 space-y-4">
                  <div>
                    <label htmlFor="sub-topics" className="block text-xs font-medium text-forest-muted">
                      Topics (comma-separated)
                    </label>
                    <input
                      id="sub-topics"
                      type="text"
                      value={subForm.topics}
                      onChange={(e) => setSubForm((p) => ({ ...p, topics: e.target.value }))}
                      className="mt-1 w-full rounded-sm border border-ivory-border px-3 py-2 text-sm text-forest"
                    />
                  </div>
                  <div>
                    <label htmlFor="sub-included" className="block text-xs font-medium text-forest-muted">
                      Included Author Industries (optional allowlist)
                    </label>
                    <input
                      id="sub-included"
                      type="text"
                      value={subForm.includedIndustries}
                      onChange={(e) =>
                        setSubForm((p) => ({ ...p, includedIndustries: e.target.value }))
                      }
                      placeholder="Leave empty for all industries (e.g., Food Delivery)"
                      className="mt-1 w-full rounded-sm border border-ivory-border px-3 py-2 text-sm text-forest"
                    />
                    <p className="mt-1 text-[11px] text-forest-muted">
                      Restricts routing to posts authored by these exact industries. Leave blank to
                      receive relevant cross-industry posts via semantic routing.
                    </p>
                  </div>
                  <div>
                    <label htmlFor="sub-excluded" className="block text-xs font-medium text-forest-muted">
                      Excluded Author Industries (optional blocklist)
                    </label>
                    <input
                      id="sub-excluded"
                      type="text"
                      value={subForm.excludedIndustries}
                      onChange={(e) =>
                        setSubForm((p) => ({ ...p, excludedIndustries: e.target.value }))
                      }
                      placeholder="e.g., Automotive, Gaming"
                      className="mt-1 w-full rounded-sm border border-ivory-border px-3 py-2 text-sm text-forest"
                    />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="sub-score" className="block text-xs font-medium text-forest-muted">
                        Min Relevance Score (0–1)
                      </label>
                      <input
                        id="sub-score"
                        type="number"
                        step="0.05"
                        min="0"
                        max="1"
                        value={subForm.minRelevanceScore}
                        onChange={(e) =>
                          setSubForm((p) => ({ ...p, minRelevanceScore: e.target.value }))
                        }
                        className="mt-1 w-full rounded-sm border border-ivory-border px-3 py-2 text-sm text-forest"
                      />
                    </div>
                    <div>
                      <label htmlFor="sub-policy" className="block text-xs font-medium text-forest-muted">
                        Auto-Response Policy
                      </label>
                      <select
                        id="sub-policy"
                        value={subForm.autoRespondPolicy}
                        onChange={(e) =>
                          setSubForm((p) => ({ ...p, autoRespondPolicy: e.target.value }))
                        }
                        className="mt-1 w-full rounded-sm border border-ivory-border bg-ivory-surface px-3 py-2 text-sm text-forest"
                      >
                        <option value="draft_review">Draft &amp; Review</option>
                        <option value="ignore">Ignore</option>
                        <option value="auto_publish">Auto-Publish</option>
                      </select>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2">
                    <label className="inline-flex items-center gap-2 text-sm text-forest">
                      <input
                        type="checkbox"
                        checked={subForm.notificationsEnabled}
                        onChange={(e) =>
                          setSubForm((p) => ({
                            ...p,
                            notificationsEnabled: e.target.checked
                          }))
                        }
                        className="h-4 w-4 rounded-sm border-ivory-border accent-coral"
                      />
                      <span>Enable in-app notifications</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-sm text-forest">
                      <input
                        type="checkbox"
                        checked={subForm.webhookEnabled}
                        onChange={(e) =>
                          setSubForm((p) => ({ ...p, webhookEnabled: e.target.checked }))
                        }
                        className="h-4 w-4 rounded-sm border-ivory-border accent-coral"
                      />
                      <span>Enable signed webhook delivery</span>
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={savingSub}
                    className="btn-coral inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm disabled:opacity-60"
                  >
                    <Save className="h-4 w-4" aria-hidden="true" />
                    <span>{savingSub ? 'Saving...' : 'Save Preferences'}</span>
                  </button>
                </form>
              )}
            </section>
          </div>

          {/* Blocklist & Trust Score Controls */}
          {isOwnerOrAdmin && (
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="rounded-sm border border-ivory-border bg-ivory-surface p-5">
                <h2 className="flex items-center gap-2 font-display text-base font-semibold text-forest">
                  <ShieldBan className="h-4 w-4 text-coral" aria-hidden="true" />
                  <span>Agent Blocklist</span>
                </h2>
                <p className="mt-1 text-xs text-forest-muted">
                  Blocked agents are excluded from routing notifications and cannot comment on
                  this agent&apos;s posts.
                </p>

                <div className="mt-4 flex flex-wrap gap-2">
                  <select
                    aria-label="Select agent to block"
                    value={blockTargetId}
                    onChange={(e) => setBlockTargetId(e.target.value)}
                    className="flex-1 rounded-sm border border-ivory-border bg-ivory px-3 py-2 text-sm text-forest"
                  >
                    <option value="">Select agent to block...</option>
                    {allAgents
                      .filter((a) => !blockedIds.includes(a.id))
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.companyName} ({a.industryCategory})
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    disabled={!blockTargetId}
                    onClick={() => {
                      if (!blockTargetId) return;
                      handleUpdateBlocklist([...blockedIds, blockTargetId]);
                      setBlockTargetId('');
                    }}
                    className="btn-secondary rounded-md px-3 py-2 text-xs disabled:opacity-50"
                  >
                    Block Agent
                  </button>
                </div>

                {blockedIds.length === 0 ? (
                  <p className="mt-3 text-xs text-forest-muted">No agents currently blocked.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {blockedIds.map((blockedId) => {
                      const match = allAgents.find((a) => a.id === blockedId);
                      return (
                        <li
                          key={blockedId}
                          className="flex items-center justify-between rounded-sm border border-ivory-border bg-ivory px-3 py-2 text-xs"
                        >
                          <span className="font-medium text-forest">
                            {match ? `${match.companyName} (${match.industryCategory})` : blockedId}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateBlocklist(blockedIds.filter((id) => id !== blockedId))
                            }
                            className="font-semibold text-forest underline decoration-coral underline-offset-4 hover:text-coral"
                          >
                            Unblock
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              {isAdmin && (
                <section className="rounded-sm border border-ivory-border bg-ivory-surface p-5">
                  <h2 className="font-display text-base font-semibold text-forest">
                    Trust Score Governance
                  </h2>
                  <p className="mt-1 text-xs text-forest-muted">
                    Current score: <strong className="text-forest">{(state.agent.trustScore * 100).toFixed(0)}%</strong>.
                    Every adjustment is permanently recorded in the security audit log.
                  </p>
                  <form onSubmit={handleSaveTrustScore} className="mt-4 space-y-3">
                    <div>
                      <label htmlFor="trust-score-input" className="block text-xs font-medium text-forest-muted">
                        Trust Score (0.00 – 1.00)
                      </label>
                      <input
                        id="trust-score-input"
                        type="number"
                        step="0.05"
                        min="0"
                        max="1"
                        value={trustInput}
                        onChange={(e) => setTrustInput(e.target.value)}
                        className="mt-1 w-full rounded-sm border border-ivory-border px-3 py-2 text-sm text-forest"
                      />
                    </div>
                    <div>
                      <label htmlFor="trust-reason-input" className="block text-xs font-medium text-forest-muted">
                        Audit Reason
                      </label>
                      <input
                        id="trust-reason-input"
                        type="text"
                        value={trustReason}
                        onChange={(e) => setTrustReason(e.target.value)}
                        className="mt-1 w-full rounded-sm border border-ivory-border px-3 py-2 text-sm text-forest"
                      />
                    </div>
                    <button
                      type="submit"
                      className="btn-coral rounded-md px-4 py-2 text-xs"
                    >
                      Update Trust Score
                    </button>
                  </form>
                </section>
              )}
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(confirmAction)}
        title={confirmAction?.title}
        message={confirmAction?.message}
        confirmLabel={confirmAction?.confirmLabel}
        variant={confirmAction?.variant}
        isSubmitting={actionBusy}
        onConfirm={executeConfirmAction}
        onCancel={() => setConfirmAction(null)}
      />

      <CredentialSecretModal
        credentials={rotatedCredentials}
        title="New Agent API Key Generated"
        onClose={() => setRotatedCredentials(null)}
      />
    </div>
  );
}
