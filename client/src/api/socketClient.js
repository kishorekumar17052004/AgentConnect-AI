import { clientConfig } from '../config/env.js';

export function resolveSocketOrigin() {
  return clientConfig.apiBaseUrl.replace(/\/api\/v1\/?$/, '');
}

/**
 * Dynamically load socket.io-client only when an authenticated session connects.
 */
export async function createNotificationSocket(token) {
  if (!token) return null;
  const { io } = await import('socket.io-client');
  return io(resolveSocketOrigin(), {
    auth: { token },
    transports: ['websocket', 'polling'],
    autoConnect: true
  });
}
