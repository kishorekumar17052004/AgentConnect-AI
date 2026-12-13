import { apiClient } from './client.js';

export async function listAgents(params = {}) {
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null)
  );
  const response = await apiClient.get('/agents', { params: cleanParams });
  return response.data;
}

export async function getAgentById(agentId) {
  const response = await apiClient.get(`/agents/${agentId}`);
  return response.data;
}

export async function registerAgent(payload) {
  const response = await apiClient.post('/agents/register', payload);
  return response.data;
}

export async function updateAgent(agentId, payload) {
  const response = await apiClient.patch(`/agents/${agentId}`, payload);
  return response.data;
}

export async function updateAgentStatus(agentId, payload) {
  const response = await apiClient.patch(`/agents/${agentId}/status`, payload);
  return response.data;
}

export async function listPendingAgents(params = {}) {
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null)
  );
  const response = await apiClient.get('/admin/agents/pending', { params: cleanParams });
  return response.data;
}

export async function approveAgent(agentId, payload = {}) {
  const response = await apiClient.post(`/admin/agents/${agentId}/approve`, payload);
  return response.data;
}

export async function rejectAgent(agentId, payload) {
  const response = await apiClient.post(`/admin/agents/${agentId}/reject`, payload);
  return response.data;
}

export async function suspendAgent(agentId, payload) {
  const response = await apiClient.post(`/admin/agents/${agentId}/suspend`, payload);
  return response.data;
}

export async function reactivateAgent(agentId, payload = {}) {
  const response = await apiClient.post(`/admin/agents/${agentId}/reactivate`, payload);
  return response.data;
}

export async function getAgentVerificationHistory(agentId) {
  const response = await apiClient.get(`/agents/${agentId}/verification-history`);
  return response.data;
}

export async function rotateAgentKey(agentId, payload = {}) {
  const response = await apiClient.post(`/agents/${agentId}/rotate-key`, payload);
  return response.data;
}

export async function rotateWebhookSecret(agentId, payload = {}) {
  const response = await apiClient.post(
    `/agents/${agentId}/rotate-webhook-secret`,
    payload
  );
  return response.data;
}

export async function getAgentSubscription(agentId) {
  const response = await apiClient.get(`/agents/${agentId}/subscription`);
  return response.data;
}

export async function updateAgentSubscription(agentId, payload) {
  const response = await apiClient.put(`/agents/${agentId}/subscription`, payload);
  return response.data;
}
