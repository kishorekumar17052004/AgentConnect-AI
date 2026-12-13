import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../App.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import * as healthApi from '../api/healthApi.js';
import * as agentsApi from '../api/agentsApi.js';

vi.mock('../api/healthApi.js', () => ({
  fetchHealthStatus: vi.fn()
}));

vi.mock('../api/notificationsApi.js', () => ({
  getUnreadCount: vi.fn().mockResolvedValue({ unreadCount: 0, failedCount: 0 })
}));

vi.mock('../api/analyticsApi.js', () => ({
  getPlatformAnalytics: vi.fn().mockResolvedValue(null)
}));

vi.mock('../api/agentsApi.js', () => ({
  listAgents: vi.fn(),
  getAgentById: vi.fn(),
  registerAgent: vi.fn(),
  updateAgent: vi.fn(),
  updateAgentStatus: vi.fn(),
  rotateAgentKey: vi.fn(),
  updateAgentSubscription: vi.fn()
}));

const MOCK_OWNER = {
  id: 'user-1',
  name: 'Priya Sharma',
  email: 'priya@swiggy.example',
  role: 'owner'
};

describe('AgentConnect AI Console Shell & Routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it('renders primary navigation items and displays connected health status when authenticated', async () => {
    healthApi.fetchHealthStatus.mockResolvedValue({
      status: 'ok',
      service: 'agentconnect-api',
      environment: 'test',
      database: { status: 'connected', readyState: 1 }
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider initialUser={MOCK_OWNER}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole('link', { name: 'Overview' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Agents' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Posts' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Routing Analytics' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Comments' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Feedback' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByText('Priya Sharma')).toBeInTheDocument();

    await waitFor(() => {
      expect(healthApi.fetchHealthStatus).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole('heading', { name: 'Operations Overview' })).toBeInTheDocument();
  });

  it('renders error banner when backend health endpoint fails', async () => {
    healthApi.fetchHealthStatus.mockRejectedValue(new Error('Connection refused'));

    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider initialUser={MOCK_OWNER}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Backend health check failed');
    });
    expect(screen.getByText('Connection refused')).toBeInTheDocument();
  });

  it('navigates between routes via React Router and keeps shell sticky with scroll reset', async () => {
    healthApi.fetchHealthStatus.mockResolvedValue({
      status: 'ok',
      service: 'agentconnect-api',
      environment: 'test',
      database: { status: 'connected', readyState: 1 }
    });
    agentsApi.listAgents.mockResolvedValue({
      items: [],
      pagination: { page: 1, limit: 12, total: 0, totalPages: 1 }
    });

    const scrollToSpy = vi.fn();
    Object.defineProperty(window, 'scrollTo', {
      value: scrollToSpy,
      writable: true,
      configurable: true
    });

    const user = userEvent.setup();

    const { container } = render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider initialUser={MOCK_OWNER}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    const desktopSidebar = container.querySelector('aside');
    expect(desktopSidebar.className).toContain('lg:sticky');
    expect(desktopSidebar.className).toContain('lg:h-screen');

    const topHeader = container.querySelector('header');
    expect(topHeader.className).toContain('sticky');
    expect(topHeader.className).toContain('top-0');

    scrollToSpy.mockClear();
    await user.click(screen.getByRole('link', { name: 'Agents' }));
    expect(await screen.findByRole('heading', { name: 'Agent Directory' })).toBeInTheDocument();
    expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
  });
});
