import { io } from 'socket.io-client';
import { clientConfig } from '../config/env.js';

export function resolveSocketOrigin() {
  return clientConfig.apiBaseUrl.replace(/\/api\/v1\/?$/, '');
}

export function createNotificationSocket(token) {
  if (!token) return null;
  return io(resolveSocketOrigin(), {
    auth: { token },
    transports: ['websocket', 'polling'],
    autoConnect: true
  });
}
