import { Server } from 'socket.io';
import { verifyJwtAndResolveUser } from '../../shared/middleware/authenticate.js';
import { Agent } from '../../models/Agent.js';

export function createSocketServer(httpServer, config, _deps = {}) {
  const logger = _deps.logger || null;

  const io = new Server(httpServer, {
    cors: {
      origin: config.corsOrigins,
      credentials: true
    }
  });

  io.use(async (socket, next) => {
    try {
      const rawAuth =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');

      const user = await verifyJwtAndResolveUser(rawAuth, config.jwtSecret);
      const ownedAgents = await Agent.find({ ownerUserId: user.id })
        .select('_id')
        .lean();

      socket.data.user = user;
      socket.data.ownedAgentIds = ownedAgents.map((a) => a._id.toString());

      return next();
    } catch {
      return next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.user.id;
    socket.join(`user:${userId}`);
    if (socket.data.user.role === 'admin') {
      socket.join('role:admin');
    }
    for (const agentId of socket.data.ownedAgentIds || []) {
      socket.join(`agent:${agentId}`);
    }

    if (logger) {
      logger.debug({ userId, socketId: socket.id }, 'Socket.IO client connected');
    }
  });

  function emitToUser(userId, event, payload) {
    if (!userId) return;
    io.to(`user:${userId.toString()}`).emit(event, payload);
  }

  function emitToAdmins(event, payload) {
    io.to('role:admin').emit(event, payload);
  }

  async function close() {
    await new Promise((resolve) => {
      io.close(() => resolve());
    });
  }

  return {
    io,
    emitToUser,
    emitToAdmins,
    close
  };
}
