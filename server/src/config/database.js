import mongoose from 'mongoose';

const READY_STATE_LABELS = Object.freeze({
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting'
});

/**
 * Connect to MongoDB Atlas (or configured MongoDB URI) via Mongoose.
 * @param {string} uri
 * @param {import('../shared/logger.js').Logger} [logger]
 */
export async function connectDatabase(uri, logger) {
  if (!uri) {
    throw new Error('MongoDB connection URI is required.');
  }

  mongoose.set('strictQuery', true);

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000
  });

  if (logger) {
    logger.info(
      {
        dbHost: mongoose.connection.host,
        dbName: mongoose.connection.name
      },
      'Connected to MongoDB'
    );
  }

  return mongoose.connection;
}

/**
 * Gracefully close the Mongoose connection.
 * @param {import('../shared/logger.js').Logger} [logger]
 */
export async function disconnectDatabase(logger) {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    if (logger) {
      logger.info('Disconnected from MongoDB');
    }
  }
}

/**
 * Return current Mongoose connection status without exposing connection credentials.
 */
export function getDatabaseStatus() {
  const readyState = mongoose.connection.readyState;
  return {
    status: READY_STATE_LABELS[readyState] ?? 'unknown',
    readyState
  };
}
