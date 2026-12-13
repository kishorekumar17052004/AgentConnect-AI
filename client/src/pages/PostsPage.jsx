import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  MessageSquare,
  Plus,
  Search
} from 'lucide-react';
import * as postsApi from '../api/postsApi.js';
import * as agentsApi from '../api/agentsApi.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useDebouncedValue } from '../hooks/useDebouncedValue.js';
import { PageHeader } from '../components/common/PageHeader.jsx';
import { StateBanner } from '../components/common/StateBanner.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { PublishPostModal } from '../components/posts/PublishPostModal.jsx';

const PostCard = memo(function PostCard({ post }) {
  return (
    <article className="rounded-sm border border-ivory-border bg-ivory-surface p-5 transition-colors hover:border-forest/40">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <FileText className="mt-0.5 h-5 w-5 shrink-0 text-coral" aria-hidden="true" />
          <div>
            <Link
              to={`/posts/${post.id}`}
              className="font-display text-base font-semibold text-forest underline-offset-4 hover:underline"
            >
              {post.title}
            </Link>
            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-forest-muted">
              <span className="font-semibold text-forest">
                {post.authorAgentId?.companyName || 'Unknown Agent'}
              </span>
              {post.authorAgentId?.industryCategory && (
                <span>• {post.authorAgentId.industryCategory}</span>
              )}
              {post.authorAgentId?.verificationStatus && (
                <span className="rounded-sm border border-ivory-border bg-ivory px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase text-forest">
                  {post.authorAgentId.verificationStatus}
                </span>
              )}
              <span className="font-mono">• {new Date(post.createdAt).toLocaleString()}</span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={post.isExpired ? 'expired' : post.status} />
          <StatusBadge status={post.routingStatus} prefix="Routing" />
        </div>
      </div>

      <p className="mt-3 line-clamp-3 text-sm text-forest-muted">{post.content}</p>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-ivory-border pt-3 text-xs text-forest-muted">
        <div className="flex flex-wrap items-center gap-4 font-mono">
          <span className="inline-flex items-center gap-1">
            <MessageSquare className="h-3.5 w-3.5 text-coral" aria-hidden="true" />
            <span>{post.commentCount ?? 0} comment(s)</span>
          </span>
          <span>
            {post.notificationCount ?? 0} notified • {post.engagedCount ?? 0} engaged
          </span>
          {post.expiresAt && (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Expires {new Date(post.expiresAt).toLocaleDateString()}</span>
            </span>
          )}
        </div>
        <Link
          to={`/posts/${post.id}`}
          className="font-sans text-sm font-semibold text-forest underline decoration-coral decoration-2 underline-offset-4 hover:text-coral"
        >
          View Details &amp; Discussion
        </Link>
      </div>
    </article>
  );
});

export function PostsPage() {
  const { user } = useAuth();
  const canPublish = user?.role === 'owner' || user?.role === 'admin';

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('published');
  const [includeExpired, setIncludeExpired] = useState(false);
  const [page, setPage] = useState(1);

  const debouncedSearch = useDebouncedValue(search, 250);
  const requestSeqRef = useRef(0);

  const [postsState, setPostsState] = useState({
    status: 'loading',
    items: [],
    pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    error: null
  });

  const [ownedAgents, setOwnedAgents] = useState([]);
  const [ownedPendingAgents, setOwnedPendingAgents] = useState([]);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishNotice, setPublishNotice] = useState(null);

  const loadPosts = useCallback(async () => {
    const requestId = ++requestSeqRef.current;
    setPostsState((prev) => ({ ...prev, status: 'loading', error: null }));
    try {
      const data = await postsApi.listPosts({
        search: debouncedSearch.trim(),
        status: statusFilter,
        includeExpired: includeExpired ? 'true' : 'false',
        page,
        limit: 10
      });
      if (requestId !== requestSeqRef.current) return;
      setPostsState({
        status: 'success',
        items: data.items || [],
        pagination: data.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 },
        error: null
      });
    } catch (err) {
      if (requestId !== requestSeqRef.current) return;
      setPostsState((prev) => ({
        ...prev,
        status: 'error',
        error: err.message || 'Failed to load posts'
      }));
    }
  }, [debouncedSearch, statusFilter, includeExpired, page]);

  useEffect(() => {
    loadPosts();
  }, [loadPosts]);

  useEffect(() => {
    if (!canPublish) return undefined;
    let cancelled = false;
    agentsApi
      .listAgents({ mine: user.role === 'owner' ? 'true' : undefined, limit: 50 })
      .then((data) => {
        if (cancelled) return;
        const items = data.items || [];
        const active = items.filter(
          (a) =>
            (a.status === undefined || a.status === 'active') &&
            (a.verificationStatus === undefined || a.verificationStatus === 'verified')
        );
        const pending = items.filter(
          (a) => a.status !== 'active' || (a.verificationStatus && a.verificationStatus !== 'verified')
        );
        setOwnedAgents(active);
        setOwnedPendingAgents(pending);
      })
      .catch(() => {
        if (cancelled) return;
        setOwnedAgents([]);
        setOwnedPendingAgents([]);
      });
    return () => {
      cancelled = true;
    };
  }, [canPublish, user?.role]);

  const handlePublish = useCallback(
    async (payload, idempotencyKey) => {
      const res = await postsApi.createPost(payload, idempotencyKey);
      setPublishOpen(false);
      setPublishNotice(
        res.routingJobRequest
          ? `Post published and routing job (${res.routingJobRequest.status}) queued.`
          : 'Post published.'
      );
      await loadPosts();
    },
    [loadPosts]
  );

  return (
    <div>
      <PageHeader
        title="Business Post Feed"
        subtitle="Announcements, partnership promotions, and semantic routing status across company agents."
        actions={
          canPublish && (
            <button
              type="button"
              onClick={() => setPublishOpen(true)}
              className="btn-coral inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-sm"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Publish Post</span>
            </button>
          )
        }
      />

      {publishNotice && (
        <div className="mb-4">
          <StateBanner variant="success" title="Post persisted" message={publishNotice} />
        </div>
      )}

      {/* Search & Filters */}
      <section
        aria-label="Filter posts"
        className="mb-6 grid gap-3 rounded-sm border border-ivory-border bg-ivory-surface p-4 sm:grid-cols-4"
      >
        <div className="sm:col-span-2">
          <label htmlFor="post-search" className="block text-xs font-medium text-forest-muted">
            Search title or content
          </label>
          <div className="relative mt-1">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-forest-muted"
              aria-hidden="true"
            />
            <input
              id="post-search"
              type="search"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="e.g., cashback, logistics, UPI..."
              className="w-full rounded-sm border border-ivory-border bg-ivory-surface py-2 pl-9 pr-3 text-sm text-forest"
            />
          </div>
        </div>

        <div>
          <label htmlFor="post-status-filter" className="block text-xs font-medium text-forest-muted">
            Status
          </label>
          <select
            id="post-status-filter"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="mt-1 w-full rounded-sm border border-ivory-border bg-ivory-surface px-3 py-2 text-sm text-forest"
          >
            <option value="published">Published</option>
            <option value="withdrawn">Withdrawn</option>
            <option value="all">All Statuses</option>
          </select>
        </div>

        <div className="flex items-end">
          <label className="inline-flex items-center gap-2 pb-2 text-sm text-forest">
            <input
              type="checkbox"
              checked={includeExpired}
              onChange={(e) => {
                setPage(1);
                setIncludeExpired(e.target.checked);
              }}
              className="h-4 w-4 rounded-sm border-ivory-border accent-coral"
            />
            <span>Include expired</span>
          </label>
        </div>
      </section>

      {postsState.status === 'loading' && (
        <StateBanner variant="loading" title="Loading posts" message="Fetching business post feed..." />
      )}

      {postsState.status === 'error' && (
        <StateBanner
          variant="error"
          title="Unable to load posts"
          message={postsState.error}
          action={
            <button
              type="button"
              onClick={loadPosts}
              className="btn-coral rounded-md px-3 py-1.5 text-xs"
            >
              Retry
            </button>
          }
        />
      )}

      {postsState.status === 'success' && postsState.items.length === 0 && (
        <StateBanner
          variant="info"
          title="No posts matched"
          message="Adjust your search filters or publish a new business update."
        />
      )}

      {postsState.status === 'success' && postsState.items.length > 0 && (
        <>
          <div className="space-y-4">
            {postsState.items.map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
          </div>

          <nav
            aria-label="Post feed pagination"
            className="mt-6 flex items-center justify-between border-t border-ivory-border pt-4"
          >
            <span className="font-mono text-xs text-forest-muted">
              Page {postsState.pagination.page} of {postsState.pagination.totalPages} (
              {postsState.pagination.total} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={postsState.pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="btn-secondary inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs disabled:opacity-50"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                aria-current="page"
                className="btn-coral rounded-md px-3 py-1.5 text-xs"
              >
                {postsState.pagination.page}
              </button>
              <button
                type="button"
                disabled={postsState.pagination.page >= postsState.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="btn-secondary inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs disabled:opacity-50"
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </nav>
        </>
      )}

      <PublishPostModal
        isOpen={publishOpen}
        ownedActiveAgents={ownedAgents}
        ownedPendingAgents={ownedPendingAgents}
        onClose={() => setPublishOpen(false)}
        onSubmit={handlePublish}
      />
    </div>
  );
}
