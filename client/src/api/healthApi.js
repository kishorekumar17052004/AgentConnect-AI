import { apiClient } from './client.js';

/**
 * Fetch API and MongoDB health status from /api/v1/health.
 */
export async function fetchHealthStatus() {
  const response = await apiClient.get('/health');
  return response.data;
}
