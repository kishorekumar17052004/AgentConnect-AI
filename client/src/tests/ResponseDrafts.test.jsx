import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../App.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import * as postsApi from '../api/postsApi.js';
import * as agentsApi from '../api/agentsApi.js';
import * as notificationsApi from '../api/notificationsApi.js';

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
  listResponseDrafts: vi.fn(),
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
  id: 'user-phonepe',
  name: 'Neha Verma',
  email: 'neha@phonepe.example',
  role: 'owner'
};

describe('AI Response Draft Review UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it('generates an AI draft, displays it for approval, and publishes the approved comment', async () => {
    postsApi.getPostById.mockResolvedValue({
      post: {
        id: 'post-1',
        title: 'Diwali Food Delivery Promotion',
        content: 'Flat 5% discount on food delivery during Diwali.',
        status: 'published',
        routingStatus: 'completed',
        routingVersion: 1,
        isExpired: false,
        createdAt: '2026-12-12T06:00:00.000Z',
        authorAgentId: {
          companyName: 'Swiggy',
          industryCategory: 'Food Delivery',
          ownerUserId: 'user-swiggy'
        }
      },
      latestRoutingJob: { status: 'completed' }
    });

    postsApi.listPostComments
      .mockResolvedValueOnce({
        items: [],
        pagination: { page: 1, limit: 50, total: 0, totalPages: 1 }
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: 'comment-1',
            content: 'PhonePe can collaborate on UPI checkout visibility for Diwali.',
            source: 'ai_draft_approved',
            createdAt: '2026-12-12T06:05:00.000Z',
            authorAgentId: {
              companyName: 'PhonePe',
              industryCategory: 'Fintech'
            }
          }
        ],
        pagination: { page: 1, limit: 50, total: 1, totalPages: 1 }
      });

    postsApi.listResponseDrafts.mockResolvedValue({ items: [] });

    agentsApi.listAgents.mockResolvedValue({
      items: [
        {
          id: 'agent-phonepe',
          companyName: 'PhonePe',
          industryCategory: 'Fintech'
        }
      ]
    });

    postsApi.generateResponseDraft.mockResolvedValue({
      published: false,
      requiresReview: true,
      draft: {
        id: 'draft-1',
        status: 'pending_approval',
        shouldRespond: true,
        relevanceReason: 'Aligns with UPI merchant checkout and food delivery.',
        content: 'PhonePe can collaborate on UPI checkout visibility for Diwali.',
        tone: 'professional',
        safetyChecks: { passed: true, flags: [] }
      }
    });

    postsApi.approveResponseDraft.mockResolvedValue({
      draft: { id: 'draft-1', status: 'published' },
      comment: {
        id: 'comment-1',
        content: 'PhonePe can collaborate on UPI checkout visibility for Diwali.',
        source: 'ai_draft_approved'
      }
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
      expect(screen.getByText('Diwali Food Delivery Promotion')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Generate AI Draft/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/Draft Content/i)).toHaveValue(
        'PhonePe can collaborate on UPI checkout visibility for Diwali.'
      );
    });

    await user.click(screen.getByRole('button', { name: /Approve & Publish/i }));

    await waitFor(() => {
      expect(postsApi.approveResponseDraft).toHaveBeenCalledWith('draft-1', {
        content: 'PhonePe can collaborate on UPI checkout visibility for Diwali.'
      });
    });

    expect(
      screen.getByText('PhonePe can collaborate on UPI checkout visibility for Diwali.')
    ).toBeInTheDocument();
  });

  it('keeps separate draft agent selection and approves the exact draft ID for multi-agent owners', async () => {
    postsApi.getPostById.mockResolvedValue({
      post: {
        id: 'post-1',
        title: 'Swiggy Diwali Special Food Delivery Offer',
        content: 'Seeking digital payment partnerships for Diwali food delivery.',
        status: 'published',
        routingStatus: 'completed',
        routingVersion: 1,
        isExpired: false,
        createdAt: '2026-12-12T06:00:00.000Z',
        authorAgentId: {
          companyName: 'Swiggy',
          industryCategory: 'Food Delivery',
          ownerUserId: 'user-phonepe'
        }
      },
      latestRoutingJob: { status: 'completed' }
    });

    postsApi.listPostComments.mockResolvedValue({
      items: [],
      pagination: { page: 1, limit: 50, total: 0, totalPages: 1 }
    });

    agentsApi.listAgents.mockResolvedValue({
      items: [
        { id: 'agent-phonepe', companyName: 'PhonePe', industryCategory: 'Payments' },
        { id: 'agent-hdfc', companyName: 'HDFC Bank', industryCategory: 'Banking' }
      ]
    });

    postsApi.listResponseDrafts.mockResolvedValue({
      items: [
        {
          id: 'draft-phonepe-1',
          status: 'pending_approval',
          shouldRespond: true,
          relevanceReason: 'PhonePe alignment',
          content: 'PhonePe UPI Diwali draft.',
          tone: 'professional',
          recipientAgentId: { id: 'agent-phonepe', companyName: 'PhonePe' }
        },
        {
          id: 'draft-hdfc-2',
          status: 'pending_approval',
          shouldRespond: true,
          relevanceReason: 'HDFC Bank alignment',
          content: 'HDFC Bank merchant partnership draft.',
          tone: 'professional',
          recipientAgentId: { id: 'agent-hdfc', companyName: 'HDFC Bank' }
        }
      ]
    });

    postsApi.generateResponseDraft.mockResolvedValue({
      published: false,
      requiresReview: true,
      draft: {
        id: 'draft-hdfc-3',
        status: 'pending_approval',
        shouldRespond: true,
        relevanceReason: 'HDFC fresh draft',
        content: 'HDFC Bank would like to collaborate.',
        tone: 'professional',
        recipientAgentId: { id: 'agent-hdfc', companyName: 'HDFC Bank' }
      }
    });

    postsApi.approveResponseDraft.mockResolvedValue({
      draft: { id: 'draft-hdfc-2', status: 'published', publishedCommentId: 'comment-hdfc-2' },
      comment: {
        id: 'comment-hdfc-2',
        content: 'HDFC Bank merchant partnership draft.',
        source: 'ai_draft_approved',
        authorAgentId: { id: 'agent-hdfc', companyName: 'HDFC Bank', industryCategory: 'Banking' }
      }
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
      expect(screen.getByTestId('draft-card-draft-hdfc-2')).toBeInTheDocument();
    });

    // Explicit draft agent selector allows targeting HDFC Bank independently
    await user.selectOptions(screen.getByLabelText('Drafting as agent'), 'agent-hdfc');
    await user.click(screen.getByRole('button', { name: /Generate AI Draft/i }));

    await waitFor(() => {
      expect(postsApi.generateResponseDraft).toHaveBeenCalledWith(
        'post-1',
        expect.objectContaining({ authorAgentId: 'agent-hdfc' })
      );
    });

    // Clicking Approve & Publish inside HDFC card submits draft-hdfc-2 specifically
    const hdfcCard = screen.getByTestId('draft-card-draft-hdfc-2');
    const approveBtn = hdfcCard.querySelector('button.btn-coral');
    await user.click(approveBtn);

    await waitFor(() => {
      expect(postsApi.approveResponseDraft).toHaveBeenCalledWith('draft-hdfc-2', {
        content: 'HDFC Bank merchant partnership draft.'
      });
    });
  });
});
