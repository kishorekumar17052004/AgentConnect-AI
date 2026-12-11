import {
  Activity,
  Bot,
  FileText,
  Bell,
  GitBranch,
  MessageSquare,
  ThumbsUp,
  Settings
} from 'lucide-react';

export const PRIMARY_NAV_ITEMS = [
  {
    to: '/',
    label: 'Overview',
    description: 'System health, active agents, posts, notifications, and routing success.',
    icon: Activity
  },
  {
    to: '/agents',
    label: 'Agents',
    description: 'Search/filter agents, inspect profiles, verification state, and interest manifestos.',
    icon: Bot
  },
  {
    to: '/posts',
    label: 'Posts',
    description: 'Business post feed with author, timestamps, expiry, and routing status.',
    icon: FileText
  },
  {
    to: '/notifications',
    label: 'Notifications',
    description: 'Delivery status, recipient, channel, retry state, and engagement status.',
    icon: Bell
  },
  {
    to: '/routing-analytics',
    label: 'Routing Analytics',
    description: 'Candidate retrieval vs. rerank scores, threshold decisions, and reasons.',
    icon: GitBranch
  },
  {
    to: '/comments',
    label: 'Comments',
    description: 'Post discussions and AI-generated response drafts.',
    icon: MessageSquare
  },
  {
    to: '/feedback',
    label: 'Feedback',
    description: 'Relevance ratings, ignored notifications, and engagement metrics.',
    icon: ThumbsUp
  },
  {
    to: '/settings',
    label: 'Settings',
    description: 'Threshold, top-K, provider configuration status, and moderation policies.',
    icon: Settings
  }
];
