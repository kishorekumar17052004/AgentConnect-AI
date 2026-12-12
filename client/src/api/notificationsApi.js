import { apiClient } from './client.js';

function cleanParams(params = {}) {
  return Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null)
  );
}

export async function listNotifications(params = {}) {
  const response = await apiClient.get('/notifications', {
    params: cleanParams(params)
  });
  return response.data;
}

export async function getUnreadCount() {
  const response = await apiClient.get('/notifications/unread-count');
  return response.data;
}

export async function markNotificationRead(notificationId) {
  const response = await apiClient.patch(`/notifications/${notificationId}/read`);
  return response.data;
}

export async function markNotificationEngaged(notificationId) {
  const response = await apiClient.patch(`/notifications/${notificationId}/engage`);
  return response.data;
}

export async function markAllNotificationsRead() {
  const response = await apiClient.post('/notifications/read-all');
  return response.data;
}

export async function retryNotification(notificationId) {
  const response = await apiClient.post(`/notifications/${notificationId}/retry`);
  return response.data;
}

export async function listDeadLetters(params = {}) {
  const response = await apiClient.get('/notifications/dead-letters', {
    params: cleanParams(params)
  });
  return response.data;
}
