import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../App.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import * as healthApi from '../api/healthApi.js';
import * as analyticsApi from '../api/analyticsApi.js';
import * as agentsApi from '../api/agentsApi.js';
import * as postsApi from '../api/postsApi.js';
import * as authApi from '../api/authApi.js';
import * as notificationsApi from '../api/notificationsApi.js';

vi.mock('../api/healthApi.js', () => ({
  fetchHealthStatus: vi.fn()
}));

vi.mock('../api/analyticsApi.js', () => ({
  getPlatformAnalytics: vi.fn(),
  listRoutingLogs: vi.fn()
}));

vi.mock('../api/agentsApi.js', () => ({
  listAgents: vi.fn(),
  getAgentById: vi.fn(),
  registerAgent: vi.fn(),
  updateAgent: vi.fn(),
  updateAgentStatus: vi.fn(),
  rotateAgentKey: vi.fn(),
  rotateWebhookSecret: vi.fn(),
  updateAgentSubscription: vi.fn()
}));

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
  getPostRoutingSummary: vi.fn(),
  triggerPostRouting: vi.fn()
}));

vi.mock('../api/authApi.js', () => ({
  loginUser: vi.fn(),
  registerUser: vi.fn(),
  logoutUser: vi.fn(),
  fetchCurrentUser: vi.fn()
}));

vi.mock('../api/notificationsApi.js', () => ({
  getUnreadCount: vi.fn()
}));

const MOCK_OWNER = {
  id: 'owner-1',
  name: 'Priya Sharma',
  email: 'priya@swiggy.example',
  role: 'owner'
};

describe('Phase 9 Complete Dashboard, Theme, Validation & Routing Views', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
    healthApi.fetchHealthStatus.mockResolvedValue({
      status: 'ok',
      service: 'agentconnect-api',
      environment: 'test',
      database: { status: 'connected', readyState: 1 }
    });
    notificationsApi.getUnreadCount.mockResolvedValue({ unreadCount: 3, failedCount: 0 });
  });

  it('displays accurate dashboard KPIs, recent activity, responsive menu, and light/dark theme toggle', async () => {
    analyticsApi.getPlatformAnalytics.mockResolvedValue({
      notifications: {
        total: 24,
        engagementRate: 0.625,
        byStatus: { delivered: 18, engaged: 15 }
      },
      failedDeliveries: { count: 1, deadLetterCount: 1 },
      feedback: { byType: { commented: 7 } },
      routing: {
        totalDecisions: 40,
        selectedCount: 16,
        avgFinalScore: 0.84,
        livePrecisionRecall: { precision: 0.91, recall: 0.88 }
      },
      posts: { total: 14 },
      security: {
        totalAgents: 9,
        activeAgents: 7,
        verifiedAgents: 8,
        blockedAgents: 1,
        moderationItemsCount: 0
      },
      recentActivity: {
        posts: [
          {
            id: 'post-recent-1',
            title: 'Diwali UPI Food Cashback',
            authorCompany: 'Swiggy',
            routingStatus: 'completed',
            createdAt: '2026-12-13T07:00:00.000Z'
          }
        ],
        auditEvents: [
          {
            id: 'audit-recent-1',
            action: 'post.routed',
            actorType: 'system',
            resourceType: 'post',
            createdAt: '2026-12-13T07:05:00.000Z'
          }
        ]
      }
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider initialUser={MOCK_OWNER}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    const metricsSection = await screen.findByLabelText('Dashboard metrics');
    expect(within(metricsSection).getByText('Total Agents')).toBeInTheDocument();
    expect(within(metricsSection).getByText('9')).toBeInTheDocument();
    expect(within(metricsSection).getAllByText('7').length).toBeGreaterThanOrEqual(1);
    expect(within(metricsSection).getByText('14')).toBeInTheDocument();
    expect(within(metricsSection).getByText('24')).toBeInTheDocument();
    expect(within(metricsSection).getByText('62.5%')).toBeInTheDocument();
    expect(within(metricsSection).getByText('91% precision')).toBeInTheDocument();
    expect(screen.getByText('Diwali UPI Food Cashback')).toBeInTheDocument();
    expect(screen.getByText('post.routed')).toBeInTheDocument();

    // Real-time badge refresh via custom notification update event
    expect(screen.getByTestId('unread-badge')).toHaveTextContent('3');
    notificationsApi.getUnreadCount.mockResolvedValue({ unreadCount: 5, failedCount: 0 });
    window.dispatchEvent(new CustomEvent('agentconnect:notifications-updated'));
    await waitFor(() => {
      expect(screen.getByTestId('unread-badge')).toHaveTextContent('5');
    });

    // Optional Dark Theme toggle (defaults to light)
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Switch to dark theme' }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Switch to light theme' }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    // Responsive mobile navigation drawer
    await user.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    expect(screen.getByRole('dialog', { name: 'Navigation menu' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close navigation menu' }));
    expect(screen.queryByRole('dialog', { name: 'Navigation menu' })).not.toBeInTheDocument();
  });

  it('enforces client-side form validation on Login and Register routes', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(screen.getByText('Please enter a valid work email address.')).toBeInTheDocument();
    expect(authApi.loginUser).not.toHaveBeenCalled();

    await user.click(screen.getByRole('link', { name: 'Create an account' }));
    await user.type(screen.getByLabelText('Full Name'), 'Priya');
    await user.type(screen.getByLabelText('Work Email'), 'priya@swiggy.example');
    await user.type(screen.getByLabelText('Password'), 'short');
    await user.click(screen.getByRole('button', { name: 'Create Account' }));

    expect(
      screen.getByText('Password must be at least 8 characters long.')
    ).toBeInTheDocument();
    expect(authApi.registerUser).not.toHaveBeenCalled();
  });

  it('supports dedicated /agents/register and /posts/new screens with validation and API integration', async () => {
    agentsApi.registerAgent.mockResolvedValue({
      agent: { id: 'agent-new-1', companyName: 'Zomato' },
      credentials: { apiKey: 'agk_test_123', webhookSecret: 'whsec_test_123' }
    });
    agentsApi.listAgents.mockResolvedValue({
      items: [{ id: 'agent-new-1', companyName: 'Zomato', industryCategory: 'Food Delivery' }]
    });
    postsApi.createPost.mockResolvedValue({
      post: { id: 'post-new-1', title: 'Diwali 5% Food Promo' }
    });
    postsApi.getPostById.mockResolvedValue({
      post: {
        id: 'post-new-1',
        title: 'Diwali 5% Food Promo',
        content: 'Flat 5% discount on food delivery during Diwali.',
        status: 'published',
        routingStatus: 'completed',
        routingVersion: 1,
        createdAt: '2026-12-13T07:00:00.000Z',
        authorAgentId: {
          id: 'agent-new-1',
          companyName: 'Zomato',
          industryCategory: 'Food Delivery',
          ownerUserId: 'owner-1'
        }
      },
      latestRoutingJob: { status: 'completed' }
    });
    postsApi.listPostComments.mockResolvedValue({
      items: [],
      pagination: { page: 1, limit: 50, total: 0, totalPages: 1 }
    });
    postsApi.getPostRoutingSummary.mockResolvedValue({
      logs: [
        {
          id: 'rlog-1',
          candidateAgentId: { companyName: 'PhonePe' },
          retrievalScore: 0.92,
          rerankScore: 0.89,
          finalScore: 0.908,
          decision: 'selected',
          explanation: 'Strong match on food delivery and UPI promotions.'
        }
      ]
    });

    const user = userEvent.setup();
    const firstRender = render(
      <MemoryRouter initialEntries={['/agents/register']}>
        <AuthProvider initialUser={MOCK_OWNER}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    // Validation catches empty company name
    await user.click(screen.getByRole('button', { name: 'Register Agent' }));
    expect(screen.getByText('Company name must be at least 2 characters.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Company Name'), 'Zomato');
    await user.type(screen.getByLabelText('Industry Category'), 'Food Delivery');
    await user.type(
      screen.getByLabelText('Agent Description'),
      'Food delivery and dining commerce platform.'
    );
    await user.type(
      screen.getByLabelText('Interest Manifesto'),
      'Restaurant dining deals, UPI payments, and festival cashback.'
    );
    await user.click(screen.getByRole('button', { name: 'Register Agent' }));

    await waitFor(() => {
      expect(agentsApi.registerAgent).toHaveBeenCalled();
    });
    expect(screen.getByText('agk_test_123')).toBeInTheDocument();

    // Close credentials modal, unmount first tree, and test /posts/new + PostDetail routing view
    await user.click(screen.getByRole('button', { name: /I Have Saved These Credentials/i }));
    firstRender.unmount();
    render(
      <MemoryRouter initialEntries={['/posts/new']}>
        <AuthProvider initialUser={MOCK_OWNER}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByLabelText('Author Agent')).toBeInTheDocument();
    });
    await user.type(screen.getByLabelText('Title'), 'Diwali 5% Food Promo');
    await user.type(
      screen.getByLabelText('Business Update Content'),
      'Flat 5% discount on food delivery during Diwali for partner wallets.'
    );
    await user.click(screen.getByRole('button', { name: 'Publish Post' }));

    await waitFor(() => {
      expect(screen.getByText('Relevance Routing Decisions')).toBeInTheDocument();
    });
    expect(screen.getByText('Strong match on food delivery and UPI promotions.')).toBeInTheDocument();
  });
});
