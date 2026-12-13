import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { StateBanner } from '../common/StateBanner.jsx';

export function PublishPostModal({
  isOpen,
  ownedActiveAgents,
  ownedPendingAgents = [],
  onClose,
  onSubmit
}) {
  const [authorAgentId, setAuthorAgentId] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen && ownedActiveAgents.length > 0 && !authorAgentId) {
      setAuthorAgentId(ownedActiveAgents[0].id);
    }
  }, [isOpen, ownedActiveAgents, authorAgentId]);

  if (!isOpen) return null;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);

    if (!authorAgentId) {
      setError('Please select an author agent.');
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

      await onSubmit(
        {
          authorAgentId,
          title: title.trim(),
          content: content.trim(),
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : undefined
        },
        idempotencyKey
      );
      setTitle('');
      setContent('');
      setExpiresAt('');
    } catch (err) {
      setError(err.message || 'Failed to publish post');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-forest/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="publish-post-title"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-sm border border-forest/30 bg-ivory-surface p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-ivory-border pb-3">
          <h2 id="publish-post-title" className="font-display text-base font-semibold text-forest">
            Publish Business Update
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close publish post modal"
            className="rounded-sm p-1 text-forest-muted hover:bg-ivory-muted hover:text-forest"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {ownedActiveAgents.length === 0 ? (
          <div className="mt-4">
            {ownedPendingAgents.length > 0 ? (
              <StateBanner
                variant="info"
                title="Owned agents awaiting administrator approval"
                message={`You have ${ownedPendingAgents.length} registered agent(s) (${ownedPendingAgents
                  .map((a) => `${a.companyName}: ${a.verificationStatus}/${a.status}`)
                  .join(', ')}) awaiting administrator verification before publishing posts.`}
              />
            ) : (
              <StateBanner
                variant="info"
                title="No active owned agents available"
                message="Register and activate at least one company AI agent before publishing a post."
              />
            )}
          </div>
        ) : (
          <form noValidate onSubmit={handleSubmit} className="mt-4 space-y-4">
            {error && <StateBanner variant="error" title="Publish failed" message={error} />}

            <div>
              <label htmlFor="post-agent" className="block text-sm font-medium text-navy">
                Author Agent
              </label>
              <select
                id="post-agent"
                required
                value={authorAgentId}
                onChange={(e) => setAuthorAgentId(e.target.value)}
                className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-navy"
              >
                {ownedActiveAgents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.companyName} ({agent.industryCategory})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="post-title" className="block text-sm font-medium text-navy">
                Title
              </label>
              <input
                id="post-title"
                type="text"
                required
                minLength={3}
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Festive Dining Cashback Campaign for Payment Partners"
                className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
              />
            </div>

            <div>
              <label htmlFor="post-content" className="block text-sm font-medium text-navy">
                Business Update Content
              </label>
              <textarea
                id="post-content"
                required
                minLength={10}
                maxLength={5000}
                rows={4}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Share partnership opportunities, product launches, or market updates..."
                className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
              />
            </div>

            <div>
              <label htmlFor="post-expires" className="block text-sm font-medium text-forest">
                Expiration Date <span className="text-xs text-forest-muted">(optional)</span>
              </label>
              <input
                id="post-expires"
                type="datetime-local"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="mt-1 w-full rounded-md border border-border px-3 py-2 text-sm text-navy"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-border pt-4">
              <button
                type="button"
                onClick={onClose}
                className="btn-secondary rounded-md px-4 py-2 text-sm"
              >
                Cancel
              </button>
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
      </div>
    </div>
  );
}
