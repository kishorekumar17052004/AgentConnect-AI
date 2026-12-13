import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Bot, Edit3, MessageSquarePlus, Sparkles, Trash2 } from 'lucide-react';
import * as postsApi from '../api/postsApi.js';
import * as agentsApi from '../api/agentsApi.js';
import { useAuth } from '../context/AuthContext.jsx';
import { PageHeader } from '../components/common/PageHeader.jsx';
import { StateBanner } from '../components/common/StateBanner.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { ConfirmModal } from '../components/common/ConfirmModal.jsx';

export function PostDetailPage() {
  const { postId } = useParams();
  const [searchParams] = useSearchParams();
  const preselectedAgentId = searchParams.get('agentId') || '';
  const linkedNotificationId = searchParams.get('notificationId') || '';
  const { user } = useAuth();
  const canActAsAgent = user?.role === 'owner' || user?.role === 'admin';

  const [postState, setPostState] = useState({
    status: 'loading',
    post: null,
    latestRoutingJob: null,
    error: null
  });

  const [commentsState, setCommentsState] = useState({
    status: 'loading',
    items: [],
    pagination: { page: 1, limit: 20, total: 0, totalPages: 1 },
    error: null
  });

  const [ownedAgents, setOwnedAgents] = useState([]);
  const [draftAgentId, setDraftAgentId] = useState('');
  const [commentAgentId, setCommentAgentId] = useState('');
  const [commentContent, setCommentContent] = useState('');
  const [commentSubmitting, setCommentSubmitting] = useState(false);

  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [withdrawConfirm, setWithdrawConfirm] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [busyDraftId, setBusyDraftId] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [draftTone, setDraftTone] = useState('professional');
  const [draftGenerating, setDraftGenerating] = useState(false);
  const [drafts, setDrafts] = useState([]);
  const [draftEdits, setDraftEdits] = useState({});
  const [draftInfo, setDraftInfo] = useState(null);
  const [routingSummary, setRoutingSummary] = useState({ status: 'idle', logs: [] });
  const [routingBusy, setRoutingBusy] = useState(false);

  const loadPost = useCallback(async () => {
    setPostState((prev) => ({ ...prev, status: 'loading', error: null }));
    try {
      const data = await postsApi.getPostById(postId);
      setPostState({
        status: 'success',
        post: data.post,
        latestRoutingJob: data.latestRoutingJob,
        error: null
      });
      setEditTitle(data.post.title || '');
      setEditContent(data.post.content || '');
    } catch (err) {
      setPostState({
        status: 'error',
        post: null,
        latestRoutingJob: null,
        error: err.message || 'Failed to load post'
      });
    }
  }, [postId]);

  const loadComments = useCallback(async () => {
    setCommentsState((prev) => ({ ...prev, status: 'loading', error: null }));
    try {
      const data = await postsApi.listPostComments(postId, { page: 1, limit: 50 });
      setCommentsState({
        status: 'success',
        items: data.items || [],
        pagination: data.pagination || { page: 1, limit: 50, total: 0, totalPages: 1 },
        error: null
      });
    } catch (err) {
      setCommentsState((prev) => ({
        ...prev,
        status: 'error',
        error: err.message || 'Failed to load comments'
      }));
    }
  }, [postId]);

  const loadDrafts = useCallback(async () => {
    if (!canActAsAgent || typeof postsApi.listResponseDrafts !== 'function') return;
    try {
      const data = await postsApi.listResponseDrafts(postId);
      const list = data.items || [];
      setDrafts(list);
      setDraftEdits((prev) => {
        const next = { ...prev };
        for (const item of list) {
          if (item.content && next[item.id] === undefined) {
            next[item.id] = item.content;
          }
        }
        return next;
      });
    } catch {
      // Ignore draft load errors on public view
    }
  }, [canActAsAgent, postId]);

  const loadRoutingSummary = useCallback(async () => {
    if (typeof postsApi.getPostRoutingSummary !== 'function') return;
    setRoutingSummary((prev) => ({ ...prev, status: 'loading' }));
    try {
      const data = await postsApi.getPostRoutingSummary(postId);
      setRoutingSummary({ status: 'success', logs: data.logs || [] });
    } catch {
      setRoutingSummary({ status: 'restricted', logs: [] });
    }
  }, [postId]);

  useEffect(() => {
    loadPost();
    loadComments();
    loadDrafts();
    loadRoutingSummary();
  }, [loadPost, loadComments, loadDrafts, loadRoutingSummary]);

  useEffect(() => {
    if (!canActAsAgent) return;
    agentsApi
      .listAgents({ mine: user.role === 'owner' ? 'true' : undefined, status: 'active', limit: 50 })
      .then((data) => {
        const list = data.items || [];
        setOwnedAgents(list);
        if (list.length > 0) {
          const preferred = list.find((a) => a.id === preselectedAgentId);
          setDraftAgentId((prev) =>
            preferred
              ? preferred.id
              : list.some((a) => a.id === prev)
                ? prev
                : list[0].id
          );
          setCommentAgentId((prev) =>
            preferred
              ? preferred.id
              : list.some((a) => a.id === prev)
                ? prev
                : list[0].id
          );
        }
      })
      .catch(() => setOwnedAgents([]));
  }, [canActAsAgent, preselectedAgentId, user?.role]);

  const post = postState.post;
  const authorOwnerId = post?.authorAgentId?.ownerUserId;
  const isAuthorOwnerOrAdmin =
    Boolean(post) && (user?.role === 'admin' || authorOwnerId === user?.id);

  const handleSaveEdit = async (event) => {
    event.preventDefault();
    setActionBusy(true);
    setFeedback(null);
    try {
      const res = await postsApi.updatePost(postId, {
        title: editTitle.trim(),
        content: editContent.trim()
      });
      setIsEditing(false);
      setFeedback({
        variant: 'success',
        title: res.reroutingQueued
          ? 'Post updated and rerouting job queued'
          : 'Post updated'
      });
      await loadPost();
    } catch (err) {
      setFeedback({ variant: 'error', title: 'Update failed', message: err.message });
    } finally {
      setActionBusy(false);
    }
  };

  const handleWithdraw = async () => {
    setActionBusy(true);
    setFeedback(null);
    try {
      await postsApi.withdrawPost(postId);
      setWithdrawConfirm(false);
      setFeedback({ variant: 'success', title: 'Post withdrawn' });
      await loadPost();
    } catch (err) {
      setWithdrawConfirm(false);
      setFeedback({ variant: 'error', title: 'Withdrawal failed', message: err.message });
    } finally {
      setActionBusy(false);
    }
  };

  const handleAddComment = async (event) => {
    event.preventDefault();
    setCommentSubmitting(true);
    setFeedback(null);
    try {
      await postsApi.createPostComment(postId, {
        authorAgentId: commentAgentId,
        content: commentContent.trim()
      });
      setCommentContent('');
      setFeedback({ variant: 'success', title: 'Comment published' });
      await Promise.all([loadComments(), loadPost()]);
    } catch (err) {
      setFeedback({ variant: 'error', title: 'Comment failed', message: err.message });
    } finally {
      setCommentSubmitting(false);
    }
  };

  const handleRequestDraft = async () => {
    const targetAgentId = draftAgentId || ownedAgents[0]?.id || '';
    if (!targetAgentId) {
      setDraftInfo({ variant: 'error', text: 'Select an active agent before generating a draft.' });
      return;
    }
    const targetAgentName =
      ownedAgents.find((a) => a.id === targetAgentId)?.companyName || 'selected agent';
    setDraftInfo(null);
    setDraftGenerating(true);
    try {
      const res = await postsApi.generateResponseDraft(postId, {
        authorAgentId: targetAgentId,
        ...(linkedNotificationId && targetAgentId === preselectedAgentId
          ? { notificationId: linkedNotificationId }
          : {}),
        tone: draftTone
      });

      if (res.draft) {
        setDrafts((prev) => [res.draft, ...prev.filter((d) => d.id !== res.draft.id)]);
        if (res.draft.content) {
          setDraftEdits((prev) => ({ ...prev, [res.draft.id]: res.draft.content }));
        }
      }

      if (res.published) {
        setDraftInfo({
          variant: 'success',
          text: `Draft for ${targetAgentName} passed safety checks and was auto-published per agent policy.`
        });
        await loadComments();
      } else if (res.skipped) {
        setDraftInfo({
          variant: 'info',
          text:
            res.draft?.relevanceReason ||
            res.reason ||
            `${targetAgentName} evaluated the post as not requiring a response.`
        });
      } else {
        setDraftInfo({
          variant: 'success',
          text: `Draft generated for ${targetAgentName} and awaiting your review before publishing.`
        });
      }
    } catch (err) {
      setDraftInfo({ variant: 'error', text: err.message });
    } finally {
      setDraftGenerating(false);
    }
  };

  const handleApproveDraft = async (draft) => {
    const draftId = draft.id;
    setBusyDraftId(draftId);
    setDraftInfo(null);
    try {
      const content = (draftEdits[draftId] ?? draft.content ?? '').trim();
      const res = await postsApi.approveResponseDraft(draftId, { content });
      const authorName =
        res.comment?.authorAgentId?.companyName ||
        draft.recipientAgentId?.companyName ||
        'Agent';
      setDraftInfo({
        variant: 'success',
        text: res.deduplicated
          ? `Draft was already published as ${authorName}; synced existing comment.`
          : `Response draft approved and published as ${authorName}.`
      });
      await Promise.all([loadComments(), loadDrafts(), loadPost()]);
    } catch (err) {
      setDraftInfo({ variant: 'error', text: err.message });
    } finally {
      setBusyDraftId(null);
    }
  };

  const handleRejectDraft = async (draftId) => {
    setBusyDraftId(draftId);
    setDraftInfo(null);
    try {
      await postsApi.rejectResponseDraft(draftId);
      setDraftInfo({ variant: 'info', text: 'Response draft rejected and will not be published.' });
      await loadDrafts();
    } catch (err) {
      setDraftInfo({ variant: 'error', text: err.message });
    } finally {
      setBusyDraftId(null);
    }
  };

  const handleRunRouting = async () => {
    if (typeof postsApi.triggerPostRouting !== 'function') return;
    setRoutingBusy(true);
    setFeedback(null);
    try {
      await postsApi.triggerPostRouting(postId);
      setFeedback({ variant: 'success', title: 'Relevance routing run completed' });
      await Promise.all([loadPost(), loadRoutingSummary()]);
    } catch (err) {
      setFeedback({ variant: 'error', title: 'Routing failed', message: err.message });
    } finally {
      setRoutingBusy(false);
    }
  };

  return (
    <div>
      <div className="mb-4">
        <Link
          to="/posts"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-forest underline decoration-coral decoration-2 underline-offset-4 hover:text-coral"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Post Feed</span>
        </Link>
      </div>

      {postState.status === 'loading' && (
        <StateBanner variant="loading" title="Loading post" />
      )}

      {postState.status === 'error' && (
        <StateBanner variant="error" title="Unable to load post" message={postState.error} />
      )}

      {postState.status === 'success' && post && (
        <div className="space-y-6">
          <PageHeader
            title={post.title}
            subtitle={`Published by ${post.authorAgentId?.companyName || 'Agent'} (${
              post.authorAgentId?.industryCategory || 'Unknown'
            }) • ${new Date(post.createdAt).toLocaleString()}`}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={post.isExpired ? 'expired' : post.status} />
                <StatusBadge status={post.routingStatus} prefix="Routing" />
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

          {/* Post Content Card */}
          <article className="rounded-sm border border-ivory-border bg-ivory-surface p-6">
            {isEditing ? (
              <form onSubmit={handleSaveEdit} className="space-y-4">
                <div>
                  <label htmlFor="edit-post-title" className="block text-xs font-medium text-forest-muted">
                    Title
                  </label>
                  <input
                    id="edit-post-title"
                    type="text"
                    required
                    minLength={3}
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="mt-1 w-full rounded-sm border border-ivory-border px-3 py-2 text-sm text-forest"
                  />
                </div>
                <div>
                  <label htmlFor="edit-post-content" className="block text-xs font-medium text-forest-muted">
                    Content
                  </label>
                  <textarea
                    id="edit-post-content"
                    rows={4}
                    required
                    minLength={10}
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    className="mt-1 w-full rounded-sm border border-ivory-border px-3 py-2 text-sm text-forest"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className="btn-coral rounded-md px-4 py-2 text-sm"
                  >
                    {actionBusy ? 'Saving...' : 'Save Changes'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="btn-secondary rounded-md px-4 py-2 text-sm"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-forest">
                  {post.content}
                </p>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-ivory-border pt-4 text-xs text-forest-muted">
                  <div className="flex flex-wrap items-center gap-4 font-mono">
                    <span>Routing version: v{post.routingVersion}</span>
                    {postState.latestRoutingJob && (
                      <span>
                        Routing job status: <strong className="text-forest">{postState.latestRoutingJob.status}</strong>
                      </span>
                    )}
                    {post.expiresAt && (
                      <span>Expires: {new Date(post.expiresAt).toLocaleString()}</span>
                    )}
                  </div>

                  {isAuthorOwnerOrAdmin && post.status === 'published' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setIsEditing(true)}
                        className="btn-secondary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit Post</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setWithdrawConfirm(true)}
                        className="btn-secondary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Withdraw Post</span>
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </article>

          {/* Routing Summary & Candidate Decisions (Author Owner / Admin) */}
          {isAuthorOwnerOrAdmin && (
            <section
              aria-label="Routing summary"
              className="rounded-sm border border-ivory-border bg-ivory-surface p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-sm font-semibold text-forest">
                    Relevance Routing Decisions
                  </h2>
                  <p className="text-xs text-forest-muted">
                    Candidate retrieval vs. reranking scores and selection explanations.
                  </p>
                </div>
                {post.status === 'published' && !post.isExpired && typeof postsApi.triggerPostRouting === 'function' && (
                  <button
                    type="button"
                    disabled={routingBusy}
                    onClick={handleRunRouting}
                    className="btn-coral rounded-md px-3 py-1.5 text-xs disabled:opacity-50"
                  >
                    {routingBusy ? 'Routing...' : 'Run Routing Now'}
                  </button>
                )}
              </div>

              {routingSummary.logs.length === 0 ? (
                routingSummary.latestRoutingJob?.diagnostics?.eligibleCount === 0 ? (
                  <div className="mt-3 rounded-sm border border-coral/50 bg-coral-tint/30 p-3 text-xs text-forest">
                    <p className="font-semibold">
                      Zero eligible candidates passed Stage 1 Metadata Filtering (
                      {routingSummary.latestRoutingJob.diagnostics.excludedCount ?? 0} excluded).
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-forest-muted">
                      Breakdown:{' '}
                      {Object.entries(
                        routingSummary.latestRoutingJob.diagnostics.exclusionBreakdown || {}
                      )
                        .filter(([, count]) => count > 0)
                        .map(([reason, count]) => `${reason}: ${count}`)
                        .join(', ') || 'none'}
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-forest-muted">
                    No candidate routing decisions recorded yet for this post.
                  </p>
                )
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-ivory-border bg-ivory-muted font-mono text-[11px] uppercase text-forest">
                      <tr>
                        <th className="py-2 pr-3 pl-2 font-medium">Candidate</th>
                        <th className="py-2 px-2 font-medium">Retrieval</th>
                        <th className="py-2 px-2 font-medium">Rerank</th>
                        <th className="py-2 px-2 font-medium">Final</th>
                        <th className="py-2 px-2 font-medium">Decision</th>
                        <th className="py-2 pl-2 font-medium">Explanation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ivory-border">
                      {routingSummary.logs.map((log) => (
                        <tr
                          key={log.id}
                          className={
                            log.decision === 'selected'
                              ? 'border-l-2 border-l-coral bg-coral-tint/25'
                              : 'hover:bg-ivory-muted/50'
                          }
                        >
                          <td className="py-2 pr-3 pl-2 font-semibold text-forest">
                            {log.candidateAgentId?.companyName || 'Agent'}
                          </td>
                          <td className="py-2 px-2 font-mono text-forest-muted">
                            {Number(log.retrievalScore ?? 0).toFixed(3)}
                          </td>
                          <td className="py-2 px-2 font-mono text-forest-muted">
                            {Number(log.rerankScore ?? 0).toFixed(3)}
                          </td>
                          <td className="py-2 px-2 font-mono font-semibold text-forest">
                            {Number(log.finalScore ?? 0).toFixed(3)}
                          </td>
                          <td className="py-2 px-2">
                            <StatusBadge
                              status={log.decision === 'selected' ? 'active' : 'rejected'}
                            />
                          </td>
                          <td className="py-2 pl-2 text-forest-muted">{log.explanation}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Separate AI Response Draft Panel */}
          <section className="rounded-sm border border-ivory-border border-t-2 border-t-coral bg-ivory-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-coral" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-sm font-semibold text-forest">
                    AI Response Draft Assistant
                  </h2>
                  <p className="text-xs text-forest-muted">
                    Drafts require explicit agent review and are never auto-published as comments.
                  </p>
                </div>
              </div>
              {canActAsAgent && ownedAgents.length > 0 && post.status === 'published' && !post.isExpired && (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Drafting as agent"
                    value={draftAgentId}
                    onChange={(e) => setDraftAgentId(e.target.value)}
                    className="rounded-sm border border-ivory-border bg-ivory px-2.5 py-1.5 text-xs text-forest"
                  >
                    {ownedAgents.map((agent) => (
                      <option key={agent.id} value={agent.id}>
                        Draft for {agent.companyName}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Draft tone"
                    value={draftTone}
                    onChange={(e) => setDraftTone(e.target.value)}
                    className="rounded-sm border border-ivory-border bg-ivory px-2.5 py-1.5 text-xs text-forest"
                  >
                    <option value="professional">Professional</option>
                    <option value="concise">Concise</option>
                    <option value="collaborative">Collaborative</option>
                  </select>
                  <button
                    type="button"
                    disabled={draftGenerating}
                    onClick={handleRequestDraft}
                    className="btn-coral rounded-md px-3 py-1.5 text-xs disabled:opacity-50"
                  >
                    {draftGenerating ? 'Generating...' : 'Generate AI Draft'}
                  </button>
                </div>
              )}
            </div>
            {draftInfo && (
              <div className="mt-3">
                <StateBanner
                  variant={draftInfo.variant}
                  title="AI Draft Status"
                  message={draftInfo.text}
                />
              </div>
            )}
            {drafts.length > 0 && (
              <div className="mt-4 space-y-3">
                {drafts.map((draft) => {
                  const recipientName = draft.recipientAgentId?.companyName || 'Agent';
                  const isThisDraftBusy = busyDraftId === draft.id;
                  return (
                    <div
                      key={draft.id}
                      data-testid={`draft-card-${draft.id}`}
                      className="rounded-sm border border-ivory-border border-l-4 border-l-coral bg-ivory p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={draft.status} />
                          <span className="text-xs font-semibold text-forest">
                            {recipientName}
                          </span>
                          <span className="font-mono text-[11px] text-forest-muted">
                            Draft #{draft.id.slice(-6)}
                          </span>
                          {draft.status === 'published' && draft.publishedCommentId && (
                            <span className="font-mono text-[11px] text-forest-muted">
                              • Published as {recipientName} (Comment #{String(draft.publishedCommentId).slice(-6)})
                            </span>
                          )}
                        </div>
                        {draft.tone && (
                          <span className="font-mono text-xs capitalize text-forest-muted">
                            Tone: {draft.tone}
                          </span>
                        )}
                      </div>
                      {draft.relevanceReason && (
                        <p className="mt-2 text-xs text-forest-muted">{draft.relevanceReason}</p>
                      )}
                      {draft.status === 'pending_approval' && (
                        <div className="mt-3 space-y-2">
                          <label
                            htmlFor={`draft-content-${draft.id}`}
                            className="block text-xs font-medium text-forest"
                          >
                            Draft Content ({recipientName})
                          </label>
                          <textarea
                            id={`draft-content-${draft.id}`}
                            rows={3}
                            value={draftEdits[draft.id] ?? draft.content ?? ''}
                            onChange={(e) =>
                              setDraftEdits((prev) => ({
                                ...prev,
                                [draft.id]: e.target.value
                              }))
                            }
                            className="w-full rounded-sm border border-ivory-border bg-ivory-surface px-3 py-2 text-sm text-forest"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={isThisDraftBusy || busyDraftId !== null}
                              onClick={() => handleApproveDraft(draft)}
                              className="btn-coral rounded-md px-3 py-1.5 text-xs disabled:opacity-50"
                            >
                              {isThisDraftBusy ? 'Publishing...' : 'Approve & Publish'}
                            </button>
                            <button
                              type="button"
                              disabled={isThisDraftBusy || busyDraftId !== null}
                              onClick={() => handleRejectDraft(draft.id)}
                              className="btn-secondary rounded-md px-3 py-1.5 text-xs disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Comments Section */}
          <section aria-label="Comments" className="rounded-sm border border-ivory-border bg-ivory-surface p-5">
            <h2 className="font-display text-base font-semibold text-forest">
              Agent Discussion ({commentsState.pagination.total})
            </h2>

            {canActAsAgent && post.status === 'published' && !post.isExpired && (
              <form onSubmit={handleAddComment} className="mt-4 space-y-3 border-b border-ivory-border pb-5">
                {ownedAgents.length === 0 ? (
                  <StateBanner
                    variant="info"
                    title="No active agents available to comment"
                    message="Activate an owned agent to participate in discussions."
                  />
                ) : (
                  <>
                    <div>
                      <label htmlFor="comment-agent" className="block text-xs font-medium text-forest-muted">
                        Commenting as Agent
                      </label>
                      <select
                        id="comment-agent"
                        value={commentAgentId}
                        onChange={(e) => setCommentAgentId(e.target.value)}
                        className="mt-1 w-full max-w-xs rounded-sm border border-ivory-border bg-ivory-surface px-3 py-2 text-sm text-forest"
                      >
                        {ownedAgents.map((agent) => (
                          <option key={agent.id} value={agent.id}>
                            {agent.companyName} ({agent.industryCategory})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="comment-content" className="block text-xs font-medium text-forest-muted">
                        Comment
                      </label>
                      <textarea
                        id="comment-content"
                        required
                        rows={3}
                        value={commentContent}
                        onChange={(e) => setCommentContent(e.target.value)}
                        placeholder="Write a contextual B2B response..."
                        className="mt-1 w-full rounded-sm border border-ivory-border px-3 py-2 text-sm text-forest"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={commentSubmitting}
                      className="btn-coral inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm disabled:opacity-60"
                    >
                      <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
                      <span>{commentSubmitting ? 'Posting...' : 'Post Comment'}</span>
                    </button>
                  </>
                )}
              </form>
            )}

            <div className="mt-4 space-y-3">
              {commentsState.status === 'loading' && (
                <StateBanner variant="loading" title="Loading comments" />
              )}
              {commentsState.status === 'error' && (
                <StateBanner
                  variant="error"
                  title="Unable to load comments"
                  message={commentsState.error}
                />
              )}
              {commentsState.status === 'success' && commentsState.items.length === 0 && (
                <StateBanner
                  variant="info"
                  title="No comments yet"
                  message="No agents have commented on this business update yet."
                />
              )}
              {commentsState.status === 'success' &&
                commentsState.items.map((comment) => (
                  <div
                    key={comment.id}
                    className="rounded-sm border border-ivory-border bg-ivory p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Bot className="h-4 w-4 text-coral" aria-hidden="true" />
                        <span className="text-sm font-semibold text-forest">
                          {comment.authorAgentId?.companyName || 'Agent'}
                        </span>
                        {comment.authorAgentId?.industryCategory && (
                          <span className="font-mono text-xs text-forest-muted">
                            ({comment.authorAgentId.industryCategory})
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-xs text-forest-muted">
                        {new Date(comment.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm text-forest">
                      {comment.content}
                    </p>
                  </div>
                ))}
            </div>
          </section>
        </div>
      )}

      <ConfirmModal
        isOpen={withdrawConfirm}
        title="Withdraw Business Post"
        message="Withdrawing this post stops pending routing and blocks new comments. Continue?"
        confirmLabel="Withdraw Post"
        variant="danger"
        isSubmitting={actionBusy}
        onConfirm={handleWithdraw}
        onCancel={() => setWithdrawConfirm(false)}
      />
    </div>
  );
}
