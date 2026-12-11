import 'dotenv/config';
import { loadConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { createLogger } from './shared/logger.js';
import { createApp } from './app.js';

async function startServer() {
  const config = loadConfig(process.env);
  const logger = createLogger({ level: config.logLevel, nodeEnv: config.nodeEnv });

  await connectDatabase(config.mongodbUri, logger);

  const { app } = createApp(config, { logger });
  const server = app.listen(config.port, () => {
    logger.info({ port: config.port }, 'AgentConnect API server listening');
  });

  const shutdown = async (signal) => {
    logger.info({ signal }, 'Graceful shutdown initiated');
    server.close(async () => {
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
