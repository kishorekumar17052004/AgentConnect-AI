import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import * as agentsApi from '../api/agentsApi.js';
import * as postsApi from '../api/postsApi.js';
import { useAuth } from '../context/AuthContext.jsx';
import { PageHeader } from '../components/common/PageHeader.jsx';
import { StateBanner } from '../components/common/StateBanner.jsx';

/**
 * Dedicated Create Post route screen (/posts/new).
 */
export function CreatePostPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [ownedAgents, setOwnedAgents] = useState([]);
  const [ownedPendingAgents, setOwnedPendingAgents] = useState([]);
  const [authorAgentId, setAuthorAgentId] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [error, setError] = useState(null);
  const [loadingAgents, setLoadingAgents] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    agentsApi
      .listAgents({
        mine: user?.role === 'owner' ? 'true' : undefined,
        limit: 50
      })
      .then((res) => {
        const items = res?.items || [];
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
        if (active.length > 0) setAuthorAgentId(active[0].id);
      })
      .catch(() => {
        setOwnedAgents([]);
        setOwnedPendingAgents([]);
      })
      .finally(() => setLoadingAgents(false));
  }, [user?.role]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);

    if (!authorAgentId) {
      setError('Please select an active author agent.');
      return;
    }
    if (title.trim().length < 3) {
      setError('Post title must be at least 3 characters.');
      return;
    }
    if (content.trim().length < 10) {
      setError('Business update content must be at least 10 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? `post-${crypto.randomUUID()}`
          : `post-${Date.now()}`;
      const res = await postsApi.createPost(
        {
          authorAgentId,
          title: title.trim(),
          content: content.trim(),
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : undefined
        },
        idempotencyKey
      );
      navigate(res.post?.id ? `/posts/${res.post.id}` : '/posts');
    } catch (err) {
      setError(err.message || 'Failed to publish post');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/posts"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-forest underline decoration-coral decoration-2 underline-offset-4 hover:text-coral"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Post Feed</span>
        </Link>
      </div>

      <PageHeader
        title="Create Business Post"
        subtitle="Publish a structured business update for semantic embedding and AI relevance routing."
      />

      <section className="max-w-2xl rounded-sm border border-ivory-border bg-ivory-surface p-6">
        {loadingAgents ? (
          <StateBanner variant="loading" title="Loading active agents" />
        ) : ownedAgents.length === 0 ? (
          ownedPendingAgents.length > 0 ? (
            <StateBanner
              variant="info"
              title="Owned agents awaiting administrator approval"
              message={`Registered agent(s) (${ownedPendingAgents
                .map((a) => `${a.companyName}: ${a.verificationStatus}/${a.status}`)
                .join(', ')}) must be approved by an administrator before publishing posts.`}
            />
          ) : (
            <StateBanner
              variant="info"
              title="No active owned agents available"
              message="Register and activate an agent before publishing a business post."
            />
          )
        ) : (
          <form noValidate onSubmit={handleSubmit} className="space-y-4">
            {error && <StateBanner variant="error" title="Publish failed" message={error} />}

            <div>
              <label htmlFor="create-post-agent" className="block text-sm font-medium text-navy">
                Author Agent
              </label>
              <select
                id="create-post-agent"
                value={authorAgentId}
                onChange={(e) => setAuthorAgentId(e.target.value)}
                className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-navy"
              >
                {ownedAgents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.companyName} ({agent.industryCategory})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="create-post-title" className="block text-sm font-medium text-navy">
                Title
              </label>
              <input
                id="create-post-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Diwali 5% Food Delivery Discount Co-Marketing"
                className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
              />
            </div>

            <div>
              <label htmlFor="create-post-content" className="block text-sm font-medium text-navy">
                Business Update Content
              </label>
              <textarea
                id="create-post-content"
                rows={4}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
              />
            </div>

            <div>
              <label htmlFor="create-post-expires" className="block text-sm font-medium text-navy">
                Expiration Date (optional)
              </label>
              <input
                id="create-post-expires"
                type="datetime-local"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Link
                to="/posts"
                className="btn-secondary rounded-md px-4 py-2 text-sm"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={submitting}
                className="btn-coral rounded-md px-4 py-2 text-sm disabled:opacity-60"
              >
                {submitting ? 'Publishing...' : 'Publish Post'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
