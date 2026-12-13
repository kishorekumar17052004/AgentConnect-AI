import { apiClient } from './client.js';

function cleanParams(params = {}) {
  return Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null)
  );
}

export async function listPosts(params = {}) {
  const response = await apiClient.get('/posts', { params: cleanParams(params) });
  return response.data;
}

export async function getPostById(postId) {
  const response = await apiClient.get(`/posts/${postId}`);
  return response.data;
}

export async function createPost(payload, idempotencyKey = null) {
  const headers = idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {};
  const response = await apiClient.post('/posts', payload, { headers });
  return response.data;
}

export async function updatePost(postId, payload) {
  const response = await apiClient.patch(`/posts/${postId}`, payload);
  return response.data;
}

export async function withdrawPost(postId) {
  const response = await apiClient.delete(`/posts/${postId}`);
  return response.data;
}

export async function listPostComments(postId, params = {}) {
  const response = await apiClient.get(`/posts/${postId}/comments`, {
    params: cleanParams(params)
  });
  return response.data;
}

export async function createPostComment(postId, payload) {
  const response = await apiClient.post(`/posts/${postId}/comments`, payload);
  return response.data;
}

export async function listRecentComments(params = {}) {
  const response = await apiClient.get('/comments', { params: cleanParams(params) });
  return response.data;
}

export async function generateResponseDraft(postId, payload) {
  const response = await apiClient.post(`/posts/${postId}/response-drafts`, payload);
  return response.data;
}

export async function listResponseDrafts(postId) {
  const response = await apiClient.get(`/posts/${postId}/response-drafts`);
  return response.data;
}

export async function approveResponseDraft(draftId, payload = {}) {
  const response = await apiClient.post(`/response-drafts/${draftId}/approve`, payload);
  return response.data;
}

export async function rejectResponseDraft(draftId) {
  const response = await apiClient.post(`/response-drafts/${draftId}/reject`);
  return response.data;
}

export async function getPostRoutingSummary(postId) {
  const response = await apiClient.get(`/posts/${postId}/routing`);
  return response.data;
}

export async function triggerPostRouting(postId) {
  const response = await apiClient.post(`/posts/${postId}/route`);
  return response.data;
}
