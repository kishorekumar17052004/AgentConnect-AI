const rawApiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();

export const clientConfig = Object.freeze({
  apiBaseUrl: rawApiBaseUrl || 'http://localhost:5000/api/v1',
  appName: import.meta.env.VITE_APP_NAME?.trim() || 'AgentConnect AI',
  mode: import.meta.env.MODE || 'development'
});
