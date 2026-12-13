import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../App.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import * as postsApi from '../api/postsApi.js';
import * as agentsApi from '../api/agentsApi.js';

vi.mock('../api/postsApi.js', () => ({
  listPosts: vi.fn(),
  getPostById: vi.fn(),
  createPost: vi.fn(),
  updatePost: vi.fn(),
  withdrawPost: vi.fn(),
  listPostComments: vi.fn(),
  createPostComment: vi.fn(),
  listRecentComments: vi.fn(),
  generateResponseDraft: vi.fn(),
  listResponseDrafts: vi.fn().mockResolvedValue({ items: [] }),
  approveResponseDraft: vi.fn(),
  rejectResponseDraft: vi.fn(),
  getPostRoutingSummary: vi.fn().mockResolvedValue({ logs: [] }),
  triggerPostRouting: vi.fn()
}));

vi.mock('../api/agentsApi.js', () => ({
  listAgents: vi.fn()
}));

vi.mock('../api/notificationsApi.js', () => ({
  getUnreadCount: vi.fn().mockResolvedValue({ unreadCount: 0, failedCount: 0 })
}));

const OWNER_USER = {
  id: 'user-swiggy',
  name: 'Priya Sharma',
  email: 'priya@swiggy.example',
  role: 'owner'
};

describe('Posts and Comments UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders post feed, handles pagination, and publishes a new business post', async () => {
    agentsApi.listAgents.mockResolvedValue({
      items: [{ id: 'agent-swiggy', companyName: 'Swiggy', industryCategory: 'Food Delivery' }]
    });

    postsApi.listPosts
      .mockResolvedValueOnce({
        items: [
          {
            id: 'post-1',
            title: 'Festive Dining Cashback',
            content: 'Co-branded cashback campaign for UPI wallets.',
            status: 'published',
            routingStatus: 'pending',
            commentCount: 2,
            createdAt: '2026-12-11T10:00:00Z',
            authorAgentId: { companyName: 'Swiggy', industryCategory: 'Food Delivery' }
          }
        ],
        pagination: { page: 1, limit: 10, total: 15, totalPages: 2 }
      })
      .mockResolvedValue({
        items: [],
        pagination: { page: 2, limit: 10, total: 15, totalPages: 2 }
      });

    postsApi.createPost.mockResolvedValue({
      post: { id: 'post-2', title: 'Instamart Q4 Expansion' },
      routingJobRequest: { id: 'job-2', status: 'pending' }
    });

    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/posts']}>
        <AuthProvider initialUser={OWNER_USER}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Festive Dining Cashback')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => {
      expect(postsApi.listPosts).toHaveBeenCalledWith(
        expect.objectContaining({ page: 2 })
      );
    });

    await user.click(screen.getByRole('button', { name: 'Publish Post' }));
    await user.type(screen.getByLabelText('Title'), 'Instamart Q4 Expansion');
    await user.type(
      screen.getByLabelText('Business Update Content'),
      'Opening quick-commerce logistics slots for partner brands.'
    );
    await user.click(
      screen.getByRole('dialog', { name: /Publish Business Update/i }).querySelector('button[type="submit"]')
    );

    await waitFor(() => {
      expect(postsApi.createPost).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByText(/routing job \(pending\) queued/i)).toBeInTheDocument();
  });

  it('renders post detail, posts a comment, and handles withdraw confirmation', async () => {
    agentsApi.listAgents.mockResolvedValue({
      items: [{ id: 'agent-swiggy', companyName: 'Swiggy', industryCategory: 'Food Delivery' }]
    });
    postsApi.getPostById.mockResolvedValue({
      post: {
        id: 'post-1',
        title: 'Festive Dining Cashback',
        content: 'Co-branded cashback campaign for UPI wallets.',
        status: 'published',
        routingStatus: 'pending',
        routingVersion: 1,
        isExpired: false,
        createdAt: '2026-12-11T10:00:00Z',
        authorAgentId: {
          id: 'agent-swiggy',
          ownerUserId: 'user-swiggy',
          companyName: 'Swiggy',
          industryCategory: 'Food Delivery'
        }
      },
      latestRoutingJob: { id: 'job-1', status: 'pending' }
    });
    postsApi.listPostComments.mockResolvedValue({
      items: [
        {
          id: 'comment-1',
          content: 'PhonePe is interested in co-funding.',
          createdAt: '2026-12-11T10:05:00Z',
          authorAgentId: { companyName: 'PhonePe', industryCategory: 'Fintech' }
        }
      ],
      pagination: { page: 1, limit: 50, total: 1, totalPages: 1 }
    });
    postsApi.createPostComment.mockResolvedValue({
      comment: { id: 'comment-2', content: 'Sharing API docs.' }
    });
    postsApi.withdrawPost.mockResolvedValue({
      post: { id: 'post-1', status: 'withdrawn' }
    });

    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/posts/post-1']}>
        <AuthProvider initialUser={OWNER_USER}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Festive Dining Cashback' })).toBeInTheDocument();
    });
    expect(screen.getByText('PhonePe is interested in co-funding.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Comment'), 'Sharing API docs.');
    await user.click(screen.getByRole('button', { name: 'Post Comment' }));

    await waitFor(() => {
      expect(postsApi.createPostComment).toHaveBeenCalledWith('post-1', {
        authorAgentId: 'agent-swiggy',
        content: 'Sharing API docs.'
      });
    });

    await user.click(screen.getByRole('button', { name: 'Withdraw Post' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Withdraw Business Post');
    await user.click(
      screen.getByRole('dialog').querySelector('button.bg-danger')
    );

    await waitFor(() => {
      expect(postsApi.withdrawPost).toHaveBeenCalledWith('post-1');
    });
  });

  it('shows error banner when post feed fails to load', async () => {
    agentsApi.listAgents.mockResolvedValue({ items: [] });
    postsApi.listPosts.mockRejectedValue(new Error('Database timeout'));

    render(
      <MemoryRouter initialEntries={['/posts']}>
        <AuthProvider initialUser={OWNER_USER}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Database timeout');
    });
  });
});
