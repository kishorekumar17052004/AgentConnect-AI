import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../App.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import * as healthApi from '../api/healthApi.js';
import * as notificationsApi from '../api/notificationsApi.js';

vi.mock('../api/healthApi.js', () => ({
  fetchHealthStatus: vi.fn()
}));

vi.mock('../api/notificationsApi.js', () => ({
  listNotifications: vi.fn(),
  getUnreadCount: vi.fn(),
  markNotificationRead: vi.fn(),
  markNotificationEngaged: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  retryNotification: vi.fn(),
  listDeadLetters: vi.fn()
}));

const MOCK_OWNER = {
  id: 'user-owner-1',
  name: 'Neha Verma',
  email: 'neha@phonepe.example',
  role: 'owner'
};

describe('Notification Center UI', () => {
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

  it('displays unread badge, notification history, failure details, and handles mark read and retry actions', async () => {
    notificationsApi.getUnreadCount.mockResolvedValue({ unreadCount: 2, failedCount: 1 });
    notificationsApi.listDeadLetters.mockResolvedValue({
      items: [
        {
          id: 'dlq-1',
          notificationId: 'notif-2',
          errorCode: 'WEBHOOK_UPSTREAM_ERROR',
          errorMessage: 'Webhook destination returned HTTP 503',
          attemptsMade: 3,
          status: 'dead_lettered'
        }
      ]
    });
    notificationsApi.listNotifications.mockResolvedValue({
      items: [
        {
          id: 'notif-1',
          channel: 'in_app',
          status: 'delivered',
          relevanceScore: 0.91,
          explanation: 'Matches UPI and food delivery promotions.',
          deliveryAttempts: 1,
          createdAt: '2026-12-12T06:00:00.000Z',
          postId: {
            _id: 'post-1',
            id: 'post-1',
            title: 'Diwali Food Delivery Promotion'
          },
          recipientAgentId: {
            _id: 'agent-1',
            id: 'agent-1',
            companyName: 'PhonePe'
          }
        },
        {
          id: 'notif-2',
          channel: 'webhook',
          status: 'failed',
          relevanceScore: 0.88,
          explanation: 'Matches merchant cashback promotions.',
          deliveryAttempts: 3,
          lastErrorCode: 'WEBHOOK_UPSTREAM_ERROR',
          lastHttpStatus: 503,
          lastError: 'Webhook destination returned HTTP 503',
          createdAt: '2026-12-12T05:30:00.000Z',
          postId: {
            _id: 'post-2',
            id: 'post-2',
            title: 'Weekend Merchant Cashback'
          },
          recipientAgentId: {
            _id: 'agent-1',
            id: 'agent-1',
            companyName: 'PhonePe'
          }
        }
      ],
      unreadCount: 2,
      pagination: { page: 1, limit: 20, total: 2, totalPages: 1 }
    });
    notificationsApi.markNotificationRead.mockResolvedValue({
      notification: { id: 'notif-1', status: 'read', readAt: '2026-12-12T06:05:00.000Z' }
    });
    notificationsApi.retryNotification.mockResolvedValue({
      notification: { id: 'notif-2', status: 'queued' }
    });

    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/notifications']}>
        <AuthProvider initialUser={MOCK_OWNER}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Notification Center' })).toBeInTheDocument();
      expect(screen.getByText('Diwali Food Delivery Promotion')).toBeInTheDocument();
    });

    // Unread badge visible
    expect(screen.getByTestId('unread-badge')).toHaveTextContent('2');

    // Notification history and delivery statuses rendered
    expect(screen.getByText('Weekend Merchant Cashback')).toBeInTheDocument();
    expect(screen.getAllByText('Delivered').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Failed').length).toBeGreaterThanOrEqual(2);

    // Failure details visible for authorized owner
    const failureRegion = screen.getByRole('region', { name: 'Delivery failure details' });
    expect(within(failureRegion).getByText(/WEBHOOK_UPSTREAM_ERROR/)).toBeInTheDocument();
    expect(within(failureRegion).getAllByText(/HTTP 503/).length).toBeGreaterThanOrEqual(1);

    // Mark notification as read
    await user.click(screen.getByRole('button', { name: /Mark Read/i }));
    expect(notificationsApi.markNotificationRead).toHaveBeenCalledWith('notif-1');

    // Retry failed webhook notification
    await user.click(screen.getByRole('button', { name: /Retry Delivery/i }));
    expect(notificationsApi.retryNotification).toHaveBeenCalledWith('notif-2');
  });
});
