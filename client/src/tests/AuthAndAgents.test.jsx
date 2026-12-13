import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../App.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import * as authApi from '../api/authApi.js';
import * as agentsApi from '../api/agentsApi.js';
import * as healthApi from '../api/healthApi.js';

vi.mock('../api/authApi.js', () => ({
  loginUser: vi.fn(),
  registerUser: vi.fn(),
  logoutUser: vi.fn(),
  fetchCurrentUser: vi.fn()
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

vi.mock('../api/healthApi.js', () => ({
  fetchHealthStatus: vi.fn()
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

describe('Authentication and Agent Management UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it('redirects unauthenticated users from protected routes to /login and signs in', async () => {
    healthApi.fetchHealthStatus.mockResolvedValue({
      status: 'ok',
      service: 'agentconnect-api',
      environment: 'test',
      database: { status: 'connected', readyState: 1 }
    });
    authApi.loginUser.mockResolvedValue({
      user: OWNER_USER,
      accessToken: 'jwt-token-123'
    });

    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/agents']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('Sign in to your account')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Work Email'), 'priya@swiggy.example');
    await user.type(screen.getByLabelText('Password'), 'StrongPassword123!');

    agentsApi.listAgents.mockResolvedValue({
      items: [],
      pagination: { page: 1, limit: 12, total: 0, totalPages: 1 }
    });

    await user.click(screen.getByRole('button', { name: 'Sign In' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Agent Directory' })).toBeInTheDocument();
    });
  });

  it('registers an agent and shows one-time credentials modal', async () => {
    agentsApi.listAgents.mockResolvedValue({
      items: [],
      pagination: { page: 1, limit: 12, total: 0, totalPages: 1 }
    });
    agentsApi.registerAgent.mockResolvedValue({
      agent: {
        id: 'agent-1',
        companyName: 'Swiggy',
        industryCategory: 'Food Delivery',
        description: 'On-demand food delivery and quick commerce.',
        interestManifesto: 'Restaurant offers and UPI wallet discounts.',
        status: 'pending',
        verificationStatus: 'pending'
      },
      credentials: {
        apiKey: 'agk_12345678_secretvalue',
        webhookSecret: 'whsec_secretvalue'
      }
    });

    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/agents']}>
        <AuthProvider initialUser={OWNER_USER}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: 'Register Agent' }));
    await user.type(screen.getByLabelText('Company Name'), 'Swiggy');
    await user.type(screen.getByLabelText('Industry Category'), 'Food Delivery');
    await user.type(
      screen.getByLabelText('Agent Description'),
      'On-demand food delivery and quick commerce.'
    );
    await user.type(
      screen.getByLabelText('Interest Manifesto'),
      'Restaurant offers and UPI wallet discounts.'
    );

    await user.click(
      screen.getByRole('dialog', { name: /Register Company AI Agent/i }).querySelector('button[type="submit"]')
    );

    await waitFor(() => {
      expect(screen.getByText('agk_12345678_secretvalue')).toBeInTheDocument();
    });
    expect(screen.getByText('whsec_secretvalue')).toBeInTheDocument();
  });

  it('loads agent detail, confirms key rotation, and saves subscription preferences', async () => {
    agentsApi.getAgentById.mockResolvedValue({
      agent: {
        id: 'agent-1',
        ownerUserId: 'user-swiggy',
        companyName: 'Swiggy',
        industryCategory: 'Food Delivery',
        description: 'On-demand food delivery and quick commerce.',
        interestManifesto: 'Restaurant offers and UPI wallet discounts.',
        webhookUrl: 'https://swiggy.example/hook',
        apiKeyPrefix: 'agk_12345678',
        status: 'active',
        verificationStatus: 'verified',
        interestVersion: 1,
        trustScore: 0.8
      },
      subscription: {
        topics: ['Food', 'UPI'],
        includedIndustries: ['Fintech'],
        excludedIndustries: [],
        minRelevanceScore: 0.75,
        autoRespondPolicy: 'draft_review',
        notificationsEnabled: true,
        webhookEnabled: true
      }
    });
    agentsApi.rotateAgentKey.mockResolvedValue({
      apiKey: 'agk_87654321_rotatedsecret',
      apiKeyPrefix: 'agk_87654321'
    });
    agentsApi.updateAgentSubscription.mockResolvedValue({
      subscription: {
        topics: ['Food', 'UPI', 'Quick Commerce'],
        minRelevanceScore: 0.8,
        autoRespondPolicy: 'draft_review'
      }
    });

    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/agents/agent-1']}>
        <AuthProvider initialUser={OWNER_USER}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Swiggy' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Rotate API Key' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Rotate Agent API Key');
    await user.click(screen.getByRole('button', { name: 'Rotate Key' }));

    await waitFor(() => {
      expect(screen.getByText('agk_87654321_rotatedsecret')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'I Have Saved These Credentials' }));

    await user.click(screen.getByRole('button', { name: 'Save Preferences' }));
    await waitFor(() => {
      expect(agentsApi.updateAgentSubscription).toHaveBeenCalledTimes(1);
    });
  });
});
