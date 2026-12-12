import 'dotenv/config';
import http from 'node:http';
import { loadConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { createLogger } from './shared/logger.js';
import { createApp } from './app.js';
import { createSocketServer } from './modules/notifications/socketServer.js';

async function startServer() {
  const config = loadConfig(process.env);
  const logger = createLogger({ level: config.logLevel, nodeEnv: config.nodeEnv });

  await connectDatabase(config.mongodbUri, logger);

  const httpServer = http.createServer();
  const socketServer = createSocketServer(httpServer, config, { logger });
  const { app, notificationQueue } = createApp(config, { logger, socketServer });
  httpServer.on('request', app);

  httpServer.listen(config.port, () => {
    logger.info({ port: config.port }, 'AgentConnect API & Socket.IO server listening');
  });

  const shutdown = async (signal) => {
    logger.info({ signal }, 'Graceful shutdown initiated');
    httpServer.close(async () => {
      await socketServer.close();
      if (notificationQueue) {
        await notificationQueue.close();
      }
      await disconnectDatabase(logger);
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('Failed to start AgentConnect API server:', err.message);
  process.exit(1);
});
