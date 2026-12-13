import { apiClient } from './client.js';

export async function recordFeedback(payload) {
  const response = await apiClient.post('/feedback', payload);
  return response.data;
}

export async function listFeedback(params = {}) {
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) => value !== '' && value !== undefined && value !== null
    )
  );
  const response = await apiClient.get('/feedback', { params: cleanParams });
  return response.data;
}

export async function getAgentInsights(agentId) {
  const response = await apiClient.get(`/feedback/insights/${agentId}`);
  return response.data;
}

export async function listRecommendations(agentId) {
  const response = await apiClient.get(`/feedback/recommendations/${agentId}`);
  return response.data;
}

export async function createPreferenceProposal(agentId) {
  const response = await apiClient.post(`/feedback/recommendations/${agentId}/propose`);
  return response.data;
}

export async function applyRecommendation(recommendationId, payload = {}) {
  const response = await apiClient.post(
    `/feedback/recommendations/${recommendationId}/apply`,
    payload
  );
  return response.data;
}

export async function dismissRecommendation(recommendationId) {
  const response = await apiClient.post(
    `/feedback/recommendations/${recommendationId}/dismiss`
  );
  return response.data;
}
