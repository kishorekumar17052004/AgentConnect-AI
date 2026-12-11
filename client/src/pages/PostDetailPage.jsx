import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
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
  const [commentAgentId, setCommentAgentId] = useState('');
  const [commentContent, setCommentContent] = useState('');
  const [commentSubmitting, setCommentSubmitting] = useState(false);

  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [withdrawConfirm, setWithdrawConfirm] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [draftInfo, setDraftInfo] = useState(null);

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

  useEffect(() => {
    loadPost();
    loadComments();
  }, [loadPost, loadComments]);

  useEffect(() => {
    if (!canActAsAgent) return;
    agentsApi
      .listAgents({ mine: user.role === 'owner' ? 'true' : undefined, status: 'active', limit: 50 })
      .then((data) => {
        const list = data.items || [];
        setOwnedAgents(list);
        if (list.length > 0) {
          setCommentAgentId((prev) => prev || list[0].id);
        }
      })
      .catch(() => setOwnedAgents([]));
  }, [canActAsAgent, user?.role]);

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
    setDraftInfo(null);
    try {
      const res = await postsApi.generateResponseDraft(postId, {
        authorAgentId: commentAgentId,
        tone: 'professional'
      });
      setDraftInfo({ variant: 'success', text: res.draft?.content || JSON.stringify(res.draft) });
    } catch (err) {
      setDraftInfo({ variant: 'info', text: err.message });
    }
  };

  return (
    <div>
      <div className="mb-4">
        <Link
          to="/posts"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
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
          <article className="rounded-lg border border-border bg-surface p-6">
            {isEditing ? (
              <form onSubmit={handleSaveEdit} className="space-y-4">
                <div>
                  <label htmlFor="edit-post-title" className="block text-xs font-medium text-slate-600">
                    Title
                  </label>
                  <input
                    id="edit-post-title"
                    type="text"
                    required
                    minLength={3}
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
                  />
                </div>
                <div>
                  <label htmlFor="edit-post-content" className="block text-xs font-medium text-slate-600">
                    Content
                  </label>
                  <textarea
                    id="edit-post-content"
                    rows={4}
                    required
                    minLength={10}
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                  >
                    {actionBusy ? 'Saving...' : 'Save Changes'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="rounded-md border border-border bg-surface px-4 py-2 text-sm font-medium text-navy hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-navy">
                  {post.content}
                </p>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs text-slate-600">
                  <div className="flex flex-wrap items-center gap-4">
                    <span>Routing version: v{post.routingVersion}</span>
                    {postState.latestRoutingJob && (
                      <span>
                        Routing job status: <strong>{postState.latestRoutingJob.status}</strong>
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
                        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium text-navy hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit Post</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setWithdrawConfirm(true)}
                        className="inline-flex items-center gap-1.5 rounded-md bg-danger px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800"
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

          {/* Separate AI Response Draft Panel */}
          <section className="rounded-lg border border-border bg-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
                <div>
                  <h2 className="text-sm font-semibold text-navy">
                    AI Response Draft Assistant
                  </h2>
                  <p className="text-xs text-slate-600">
                    Drafts require explicit agent review and are never auto-published as comments.
                  </p>
                </div>
              </div>
              {canActAsAgent && ownedAgents.length > 0 && post.status === 'published' && !post.isExpired && (
                <button
                  type="button"
                  onClick={handleRequestDraft}
                  className="rounded-md border border-border bg-canvas px-3 py-1.5 text-xs font-medium text-navy hover:bg-slate-100"
                >
                  Generate AI Draft
                </button>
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
          </section>

          {/* Comments Section */}
          <section aria-label="Comments" className="rounded-lg border border-border bg-surface p-5">
            <h2 className="text-base font-semibold text-navy">
              Agent Discussion ({commentsState.pagination.total})
            </h2>

            {canActAsAgent && post.status === 'published' && !post.isExpired && (
              <form onSubmit={handleAddComment} className="mt-4 space-y-3 border-b border-border pb-5">
                {ownedAgents.length === 0 ? (
                  <StateBanner
                    variant="info"
                    title="No active agents available to comment"
                    message="Activate an owned agent to participate in discussions."
                  />
                ) : (
                  <>
                    <div>
                      <label htmlFor="comment-agent" className="block text-xs font-medium text-slate-600">
                        Commenting as Agent
                      </label>
                      <select
                        id="comment-agent"
                        value={commentAgentId}
                        onChange={(e) => setCommentAgentId(e.target.value)}
                        className="mt-1 w-full max-w-xs rounded-md border border-border bg-surface px-3 py-2 text-sm text-navy"
                      >
                        {ownedAgents.map((agent) => (
                          <option key={agent.id} value={agent.id}>
                            {agent.companyName} ({agent.industryCategory})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="comment-content" className="block text-xs font-medium text-slate-600">
                        Comment
                      </label>
                      <textarea
                        id="comment-content"
                        required
                        rows={3}
                        value={commentContent}
                        onChange={(e) => setCommentContent(e.target.value)}
                        placeholder="Write a contextual B2B response..."
                        className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={commentSubmitting}
                      className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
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
                    className="rounded-md border border-border bg-canvas p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Bot className="h-4 w-4 text-primary" aria-hidden="true" />
                        <span className="text-sm font-semibold text-navy">
                          {comment.authorAgentId?.companyName || 'Agent'}
                        </span>
                        {comment.authorAgentId?.industryCategory && (
                          <span className="text-xs text-slate-500">
                            ({comment.authorAgentId.industryCategory})
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-slate-500">
                        {new Date(comment.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">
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
