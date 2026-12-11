import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../App.jsx';
import * as healthApi from '../api/healthApi.js';

vi.mock('../api/healthApi.js', () => ({
  fetchHealthStatus: vi.fn()
}));

describe('AgentConnect AI Console Shell & Routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders primary navigation items and displays connected health status', async () => {
    healthApi.fetchHealthStatus.mockResolvedValue({
      status: 'ok',
      service: 'agentconnect-api',
      environment: 'test',
      database: { status: 'connected', readyState: 1 }
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AppRoutes />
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

    await waitFor(() => {
      expect(screen.getByText('API and database connected')).toBeInTheDocument();
    });
    expect(screen.getByText('connected')).toBeInTheDocument();
  });

  it('renders error banner when backend health endpoint fails', async () => {
    healthApi.fetchHealthStatus.mockRejectedValue(new Error('Connection refused'));

    render(
      <MemoryRouter initialEntries={['/']}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Backend health check failed');
    });
    expect(screen.getByText('Connection refused')).toBeInTheDocument();
  });

  it('navigates between routes via React Router', async () => {
    healthApi.fetchHealthStatus.mockResolvedValue({
      status: 'ok',
      service: 'agentconnect-api',
      environment: 'test',
      database: { status: 'connected', readyState: 1 }
    });

    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/']}>
        <AppRoutes />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('link', { name: 'Agents' }));
    expect(screen.getByRole('heading', { name: 'Agent Directory' })).toBeInTheDocument();
  });
});
