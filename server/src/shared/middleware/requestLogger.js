import pinoHttp from 'pino-http';

/**
 * Create structured HTTP request logging middleware bound to the shared logger.
 * @param {import('pino').Logger} logger
 */
export function createRequestLogger(logger) {
  return pinoHttp({
    logger,
    genReqId: (req) => req.id,
    customLogLevel: (_req, res, err) => {
      if (err || res.statusCode >= 500) return 'error';
      if (res.statusCode >= 400) return 'warn';
      return 'info';
    },
    customSuccessMessage: (req, res) => `${req.method} ${req.url} -> ${res.statusCode}`,
    customErrorMessage: (req, res, err) =>
      `${req.method} ${req.url} -> ${res.statusCode} (${err?.message || 'error'})`
  });
}
