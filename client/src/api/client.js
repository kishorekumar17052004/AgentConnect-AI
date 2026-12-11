import axios from 'axios';
import { clientConfig } from '../config/env.js';

const TOKEN_STORAGE_KEY = 'agentconnect_access_token';
let unauthorizedListener = null;

export const tokenStorage = {
  get() {
    try {
      return window.localStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  },
  set(token) {
    try {
      if (token) {
        window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
      } else {
        window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  },
  clear() {
    try {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
};

export function registerUnauthorizedListener(listener) {
  unauthorizedListener = listener;
  return () => {
    if (unauthorizedListener === listener) {
      unauthorizedListener = null;
    }
  };
}

export const apiClient = axios.create({
  baseURL: clientConfig.apiBaseUrl,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json'
  }
});

apiClient.interceptors.request.use((config) => {
  const token = tokenStorage.get();
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status || 0;
    const serverError = error.response?.data?.error;

    if (status === 401 && unauthorizedListener) {
      unauthorizedListener();
    }

    const normalized = new Error(
      serverError?.message || error.message || 'Network request failed'
    );
    normalized.status = status;
    normalized.code = serverError?.code || 'NETWORK_ERROR';
    normalized.details = serverError?.details || null;
    normalized.requestId = serverError?.requestId || null;
    return Promise.reject(normalized);
  }
);
