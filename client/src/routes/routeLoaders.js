import { lazy } from 'react';

function lazyNamed(loader, exportName) {
  return lazy(() =>
    loader().then((mod) => ({ default: mod[exportName] }))
  );
}

const ROUTE_LOADERS = {
  '/': () => import('../pages/OverviewPage.jsx'),
  '/agents': () => import('../pages/AgentsPage.jsx'),
  '/agents/register': () => import('../pages/RegisterAgentPage.jsx'),
  '/agents/:agentId': () => import('../pages/AgentDetailPage.jsx'),
  '/posts': () => import('../pages/PostsPage.jsx'),
  '/posts/new': () => import('../pages/CreatePostPage.jsx'),
  '/posts/:postId': () => import('../pages/PostDetailPage.jsx'),
  '/notifications': () => import('../pages/NotificationsPage.jsx'),
  '/routing-analytics': () => import('../pages/RoutingAnalyticsPage.jsx'),
  '/comments': () => import('../pages/CommentsPage.jsx'),
  '/feedback': () => import('../pages/FeedbackPage.jsx'),
  '/settings': () => import('../pages/SettingsPage.jsx'),
  '*': () => import('../pages/NotFoundPage.jsx')
};

const prefetchedPaths = new Set();

/**
 * Prefetch a route chunk on hover/focus so lazy navigation feels instant.
 */
export function preloadRoute(path) {
  const loader = ROUTE_LOADERS[path];
  if (!loader || prefetchedPaths.has(path)) return;
  prefetchedPaths.add(path);
  loader().catch(() => {
    prefetchedPaths.delete(path);
  });
}

export const LazyOverviewPage = lazyNamed(ROUTE_LOADERS['/'], 'OverviewPage');
export const LazyAgentsPage = lazyNamed(ROUTE_LOADERS['/agents'], 'AgentsPage');
export const LazyRegisterAgentPage = lazyNamed(
  ROUTE_LOADERS['/agents/register'],
  'RegisterAgentPage'
);
export const LazyAgentDetailPage = lazyNamed(
  ROUTE_LOADERS['/agents/:agentId'],
  'AgentDetailPage'
);
export const LazyPostsPage = lazyNamed(ROUTE_LOADERS['/posts'], 'PostsPage');
export const LazyCreatePostPage = lazyNamed(
  ROUTE_LOADERS['/posts/new'],
  'CreatePostPage'
);
export const LazyPostDetailPage = lazyNamed(
  ROUTE_LOADERS['/posts/:postId'],
  'PostDetailPage'
);
export const LazyNotificationsPage = lazyNamed(
  ROUTE_LOADERS['/notifications'],
  'NotificationsPage'
);
export const LazyRoutingAnalyticsPage = lazyNamed(
  ROUTE_LOADERS['/routing-analytics'],
  'RoutingAnalyticsPage'
);
export const LazyCommentsPage = lazyNamed(
  ROUTE_LOADERS['/comments'],
  'CommentsPage'
);
export const LazyFeedbackPage = lazyNamed(
  ROUTE_LOADERS['/feedback'],
  'FeedbackPage'
);
export const LazySettingsPage = lazyNamed(
  ROUTE_LOADERS['/settings'],
  'SettingsPage'
);
export const LazyNotFoundPage = lazyNamed(ROUTE_LOADERS['*'], 'NotFoundPage');
