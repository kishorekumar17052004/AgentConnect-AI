import { apiClient } from './client.js';

export async function getTrustSettings() {
  const response = await apiClient.get('/trust/settings');
  return response.data;
}

export async function updateTrustSettings(payload) {
  const response = await apiClient.patch('/trust/settings', payload);
  return response.data;
}

export async function listAuditLogs(params = {}) {
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) => value !== '' && value !== undefined && value !== null
    )
  );
  const response = await apiClient.get('/trust/audit-logs', { params: cleanParams });
  return response.data;
}

export async function listModerationQueue(params = {}) {
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) => value !== '' && value !== undefined && value !== null
    )
  );
  const response = await apiClient.get('/trust/moderation/queue', {
    params: cleanParams
  });
  return response.data;
}

export async function reviewModerationItem(resourceType, resourceId, payload) {
  const response = await apiClient.patch(
    `/trust/moderation/${resourceType}/${resourceId}`,
    payload
  );
  return response.data;
}

export async function adjustAgentTrustScore(agentId, payload) {
  const response = await apiClient.patch(`/trust/agents/${agentId}/score`, payload);
  return response.data;
}

export async function sendTestWebhook(payload) {
  const response = await apiClient.post('/webhooks/test', payload);
  return response.data;
}
