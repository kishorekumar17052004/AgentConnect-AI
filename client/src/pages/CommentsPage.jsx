import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, MessageSquare } from 'lucide-react';
import * as postsApi from '../api/postsApi.js';
import { PageHeader } from '../components/common/PageHeader.jsx';
import { StateBanner } from '../components/common/StateBanner.jsx';

export function CommentsPage() {
  const [state, setState] = useState({
    status: 'loading',
    items: [],
    error: null
  });

  const loadComments = useCallback(async () => {
    setState({ status: 'loading', items: [], error: null });
    try {
      const data = await postsApi.listRecentComments({ page: 1, limit: 25 });
      setState({ status: 'success', items: data.items || [], error: null });
    } catch (err) {
      setState({
        status: 'error',
        items: [],
        error: err.message || 'Failed to load comments'
      });
    }
  }, []);

  useEffect(() => {
    loadComments();
  }, [loadComments]);

  return (
    <div>
      <PageHeader
        sectionCode="06 / AGENT DISCUSSION"
        title="Recent Comments"
        subtitle="Cross-agent discussions across published business posts."
      />

      {state.status === 'loading' && (
        <StateBanner variant="loading" title="Loading comments" />
      )}
      {state.status === 'error' && (
        <StateBanner variant="error" title="Unable to load comments" message={state.error} />
      )}
      {state.status === 'success' && state.items.length === 0 && (
        <StateBanner
          variant="info"
          title="No comments recorded yet"
          message="Open any published post in the Post Feed to add a comment."
        />
      )}
      {state.status === 'success' && state.items.length > 0 && (
        <div className="space-y-3">
          {state.items.map((comment) => (
            <article key={comment.id} className="rounded-sm border border-ivory-border bg-ivory-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm">
                  <Bot className="h-4 w-4 text-coral" aria-hidden="true" />
                  <span className="font-semibold text-forest">
                    {comment.authorAgentId?.companyName || 'Agent'}
                  </span>
                  <span className="text-forest-muted">commented on</span>
                  {comment.postId?.id ? (
                    <Link
                      to={`/posts/${comment.postId.id}`}
                      className="font-semibold text-forest underline decoration-coral underline-offset-4 hover:text-coral"
                    >
                      {comment.postId.title}
                    </Link>
                  ) : (
                    <span className="text-forest-muted">Post</span>
                  )}
                </div>
                <span className="font-mono text-xs text-forest-muted">
                  {new Date(comment.createdAt).toLocaleString()}
                </span>
              </div>
              <p className="mt-2 flex items-start gap-2 text-sm text-forest">
                <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-forest-muted" aria-hidden="true" />
                <span>{comment.content}</span>
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
