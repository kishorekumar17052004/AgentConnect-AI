import axios from 'axios';
import { clientConfig } from '../config/env.js';

export const apiClient = axios.create({
  baseURL: clientConfig.apiBaseUrl,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json'
  }
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const serverError = error.response?.data?.error;
    const normalized = new Error(
      serverError?.message || error.message || 'Network request failed'
    );
    normalized.status = error.response?.status || 0;
    normalized.code = serverError?.code || 'NETWORK_ERROR';
    normalized.requestId = serverError?.requestId || null;
    return Promise.reject(normalized);
  }
);
