import { apiClient } from './client.js';

export async function getPlatformAnalytics() {
  const response = await apiClient.get('/analytics/overview');
  return response.data;
}

export async function listRoutingLogs(params = {}) {
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) => value !== '' && value !== undefined && value !== null
    )
  );
  const response = await apiClient.get('/routing-logs', { params: cleanParams });
  return response.data;
}
