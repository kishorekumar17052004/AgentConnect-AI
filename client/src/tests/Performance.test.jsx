import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext.jsx';
import { AgentsPage } from '../pages/AgentsPage.jsx';
import { createNotificationSocket } from '../api/socketClient.js';
import { preloadRoute } from '../routes/routeLoaders.js';
import * as agentsApi from '../api/agentsApi.js';

vi.mock('../api/agentsApi.js', () => ({
  listAgents: vi.fn(),
  registerAgent: vi.fn()
}));

const MOCK_OWNER = {
  id: 'owner-1',
  name: 'Priya Sharma',
  email: 'priya@swiggy.example',
  role: 'owner'
};

describe('Frontend Performance Optimizations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('debounces rapid agent search typing into a single API request', async () => {
    agentsApi.listAgents.mockResolvedValue({
      items: [],
      pagination: { page: 1, limit: 12, total: 0, totalPages: 1 }
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AuthProvider initialUser={MOCK_OWNER}>
          <AgentsPage />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(agentsApi.listAgents).toHaveBeenCalledTimes(1);
    });

    const searchInput = screen.getByLabelText(/Search company, description, or interests/i);
    await user.type(searchInput, 'Swiggy');

    await waitFor(() => {
      expect(agentsApi.listAgents).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: 'Swiggy' })
      );
    });

    // Initial load (1) + single debounced search call (1) = 2 calls (not 1 + 6 per keystroke)
    expect(agentsApi.listAgents).toHaveBeenCalledTimes(2);
  });

  it('skips loading socket client when no token is provided and supports route preloading', async () => {
    const emptySocket = await createNotificationSocket(null);
    expect(emptySocket).toBeNull();

    // Route preloader gracefully ignores unknown routes and loads known routes without throwing
    expect(() => preloadRoute('/unknown-route')).not.toThrow();
    expect(() => preloadRoute('/agents')).not.toThrow();
  });
});
