import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../App.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import * as healthApi from '../api/healthApi.js';
import * as analyticsApi from '../api/analyticsApi.js';
import * as agentsApi from '../api/agentsApi.js';
import * as postsApi from '../api/postsApi.js';
import * as feedbackApi from '../api/feedbackApi.js';
import * as trustApi from '../api/trustApi.js';

vi.mock('../api/healthApi.js', () => ({
  fetchHealthStatus: vi.fn()
}));

vi.mock('../api/notificationsApi.js', () => ({
  getUnreadCount: vi.fn().mockResolvedValue({ unreadCount: 0, failedCount: 0 })
}));

vi.mock('../api/analyticsApi.js', () => ({
  getPlatformAnalytics: vi.fn(),
  listRoutingLogs: vi.fn()
}));

vi.mock('../api/agentsApi.js', () => ({
  listAgents: vi.fn(),
  listPendingAgents: vi.fn().mockResolvedValue({ items: [] }),
  approveAgent: vi.fn(),
  rejectAgent: vi.fn(),
  suspendAgent: vi.fn(),
  reactivateAgent: vi.fn(),
  getAgentVerificationHistory: vi.fn().mockResolvedValue({ verificationHistory: [] }),
  getAgentById: vi.fn(),
  registerAgent: vi.fn(),
  updateAgent: vi.fn(),
  updateAgentStatus: vi.fn(),
  rotateAgentKey: vi.fn(),
  rotateWebhookSecret: vi.fn(),
  updateAgentSubscription: vi.fn()
}));

vi.mock('../api/postsApi.js', () => ({
  listPosts: vi.fn()
}));

vi.mock('../api/feedbackApi.js', () => ({
  recordFeedback: vi.fn(),
  listFeedback: vi.fn(),
  getAgentInsights: vi.fn(),
  listRecommendations: vi.fn(),
  createPreferenceProposal: vi.fn(),
  applyRecommendation: vi.fn(),
  dismissRecommendation: vi.fn()
}));

vi.mock('../api/trustApi.js', () => ({
  getTrustSettings: vi.fn(),
  updateTrustSettings: vi.fn(),
  listAuditLogs: vi.fn(),
  listModerationQueue: vi.fn(),
  reviewModerationItem: vi.fn(),
  adjustAgentTrustScore: vi.fn(),
  sendTestWebhook: vi.fn()
}));

const MOCK_ADMIN = {
  id: 'admin-1',
  name: 'Security Admin',
  email: 'admin@agentconnect.example',
  role: 'admin'
};

describe('Phase 8 Trust, Safety, Feedback & Analytics UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    healthApi.fetchHealthStatus.mockResolvedValue({
      status: 'ok',
      service: 'agentconnect-api',
      environment: 'test',
      database: { status: 'connected', readyState: 1 }
    });
  });

  it('renders Routing Analytics with score distribution, live precision/recall, active agents, and logs', async () => {
    analyticsApi.getPlatformAnalytics.mockResolvedValue({
      notifications: { total: 12, engagementRate: 0.75 },
      failedDeliveries: { count: 1, deadLetterCount: 1, recentFailures: [] },
      routing: {
        threshold: 0.75,
        totalDecisions: 8,
        selectedCount: 5,
        rejectedCount: 3,
        avgFinalScore: 0.81,
        scoreDistribution: [
          { range: '0.75 - 0.89', total: 5, selected: 5, rejected: 0 },
          { range: '0.40 - 0.59', total: 3, selected: 0, rejected: 3 }
        ],
        livePrecisionRecall: { evaluatedPairs: 6, precision: 0.83, recall: 1.0 }
      },
      mostActiveAgents: [
        {
          agentId: 'agent-1',
          companyName: 'PhonePe',
          industryCategory: 'Fintech',
          postsCount: 2,
          commentsCount: 4,
          engagedCount: 5,
          trustScore: 0.9
        }
      ]
    });
    analyticsApi.listRoutingLogs.mockResolvedValue({
      items: [
        {
          id: 'log-1',
          postId: { id: 'post-1', title: 'Diwali Food Promo' },
          candidateAgentId: { id: 'agent-1', companyName: 'PhonePe' },
          retrievalScore: 0.91,
          rerankScore: 0.88,
          finalScore: 0.9,
          decision: 'selected',
          decisionReasonCode: 'selected',
          explanation: 'Matches UPI cashback and food delivery.'
        }
      ],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 }
    });

    render(
      <MemoryRouter initialEntries={['/routing-analytics']}>
        <AuthProvider initialUser={MOCK_ADMIN}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Routing Analytics' })).toBeInTheDocument();
      expect(screen.getByText('Relevance Score Distribution')).toBeInTheDocument();
    });
    expect(screen.getByText('83% / 100%')).toBeInTheDocument();
    expect(screen.getAllByText('PhonePe').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Diwali Food Promo')).toBeInTheDocument();
  });

  it('renders Feedback page, displays ignored topics, and applies recommendation after confirmation', async () => {
    agentsApi.listAgents.mockResolvedValue({
      items: [{ id: 'agent-1', companyName: 'PhonePe', industryCategory: 'Fintech' }]
    });
    postsApi.listPosts.mockResolvedValue({
      items: [{ id: 'post-1', title: 'Diwali UPI Food Promo' }]
    });
    feedbackApi.listFeedback.mockResolvedValue({ items: [] });
    feedbackApi.getAgentInsights.mockResolvedValue({
      metrics: {
        engagementRate: 0.67,
        ignoreRate: 0.33,
        engagedNotificationsCount: 2,
        totalDeliveredNotifications: 3,
        avgRelevanceRating: 4.2,
        counts: { relevant: 2, not_relevant: 1, notification_ignored: 1 }
      },
      frequentlyIgnoredTopics: [{ topic: 'Motorcycles', count: 3 }]
    });
    feedbackApi.listRecommendations.mockResolvedValue({
      items: [
        {
          id: 'rec-1',
          status: 'pending',
          createdAt: '2026-12-13T08:00:00.000Z',
          rationale: 'Exclude repeatedly ignored Automotive industry.',
          suggestedExcludeIndustries: ['Automotive'],
          suggestedAddTopics: ['Food Delivery']
        }
      ]
    });
    feedbackApi.applyRecommendation.mockResolvedValue({
      recommendation: { id: 'rec-1', status: 'applied' }
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/feedback']}>
        <AuthProvider initialUser={MOCK_ADMIN}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Feedback & Relevance Improvement' })
      ).toBeInTheDocument();
      expect(screen.getByText('Motorcycles (3)')).toBeInTheDocument();
    });
    expect(
      screen.getByText('Exclude repeatedly ignored Automotive industry.')
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Approve & Apply/i }));
    await user.click(screen.getAllByRole('button', { name: /Approve & Apply/i }).at(-1));

    await waitFor(() => {
      expect(feedbackApi.applyRecommendation).toHaveBeenCalledWith('rec-1', {
        applyTopics: true,
        applyExcludedIndustries: true,
        applyMinRelevanceScore: true,
        applyManifestoAddition: false
      });
    });
  });

  it('renders Settings, Trust & Security page with moderation queue and audit logs', async () => {
    trustApi.getTrustSettings.mockResolvedValue({
      settings: {
        routing: { relevanceThreshold: 0.75, vectorTopK: 50, maxRecipientsPerPost: 5 },
        trustAndSafety: {
          minAgentTrustScore: 0.2,
          contentModerationMode: 'standard',
          strictPromptInjectionBlock: true,
          webhookSignatureToleranceSec: 300,
          rateLimitMax: 100,
          authRateLimitMax: 20,
          aiRateLimitMax: 30,
          writeRateLimitMax: 60
        },
        providers: {
          embedding: { provider: 'gemini', model: 'gemini-embedding-001', dimensions: 1536, configured: true },
          reranker: { provider: 'local_reranker', model: 'local-cross-scorer-v1', configured: true },
          llm: { provider: 'gemini', model: 'gemini-2.0-flash', configured: true },
          queue: { backend: 'in_memory' }
        }
      }
    });
    trustApi.listAuditLogs.mockResolvedValue({
      items: [
        {
          id: 'audit-1',
          createdAt: '2026-12-13T08:00:00.000Z',
          action: 'agent.key_rotated',
          actorType: 'user',
          resourceType: 'agent',
          requestId: 'req-123'
        }
      ]
    });
    trustApi.listModerationQueue.mockResolvedValue({
      posts: [
        {
          id: 'post-flag-1',
          title: 'Suspicious Prompt Injection Post',
          moderationStatus: 'flagged',
          moderationFlags: ['prompt_injection:instruction_override']
        }
      ],
      comments: []
    });
    agentsApi.listPendingAgents.mockResolvedValue({
      items: [
        {
          id: 'agent-pending-1',
          companyName: 'Swiggy',
          industryCategory: 'Food Delivery',
          description: 'Food delivery and quick commerce.',
          interestManifesto: 'Restaurant promotions and UPI cashback.',
          status: 'pending',
          verificationStatus: 'pending'
        }
      ]
    });
    agentsApi.listAgents.mockResolvedValue({ items: [] });
    agentsApi.approveAgent.mockResolvedValue({
      agent: { id: 'agent-pending-1', status: 'active', verificationStatus: 'verified' }
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/settings']}>
        <AuthProvider initialUser={MOCK_ADMIN}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Settings, Trust & Security' })
      ).toBeInTheDocument();
      expect(screen.getByText('Agent Verification & Approval Queue')).toBeInTheDocument();
    });
    expect(screen.getByText('Swiggy')).toBeInTheDocument();
    expect(screen.getByText('Post: Suspicious Prompt Injection Post')).toBeInTheDocument();
    expect(screen.getByText('agent.key_rotated')).toBeInTheDocument();

    const injectionCheckbox = screen.getByRole('checkbox', {
      name: /Reject posts\/comments containing prompt injection attempts/i
    });
    expect(injectionCheckbox).toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Approve Agent' }));
    await waitFor(() => {
      expect(agentsApi.approveAgent).toHaveBeenCalledWith('agent-pending-1', {
        reason: 'Approved by administrator in Settings verification queue'
      });
    });
  });
});
