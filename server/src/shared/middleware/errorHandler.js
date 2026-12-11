import { AppError, NotFoundError } from '../errors.js';

/**
 * Forward unmatched API routes to the centralized error handler.
 */
export function notFoundHandler(req, _res, next) {
  next(new NotFoundError(`Route not found: ${req.method} ${req.originalUrl}`));
}

/**
 * Normalize errors into a consistent JSON envelope without leaking stack traces or secrets.
 * @param {import('pino').Logger} logger
 */
export function createErrorHandler(logger) {
  return (err, req, res, _next) => {
    let statusCode = 500;
    let code = 'INTERNAL_ERROR';
    let message = 'An unexpected error occurred';
    let details = null;

    if (err instanceof AppError) {
      statusCode = err.statusCode;
      code = err.code;
      message = err.message;
      details = err.details;
    } else if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
      statusCode = 400;
      code = 'INVALID_JSON';
      message = 'Malformed JSON request body';
    } else if (err?.name === 'ValidationError') {
      statusCode = 400;
      code = 'VALIDATION_ERROR';
      message = 'Validation failed';
      details = Object.values(err.errors || {}).map((item) => ({
        field: item.path,
        message: item.message
      }));
    } else if (err?.name === 'CastError') {
      statusCode = 400;
      code = 'INVALID_IDENTIFIER';
      message = `Invalid identifier for ${err.path || 'parameter'}`;
    } else if (err?.code === 11000) {
      statusCode = 409;
      code = 'CONFLICT';
      const duplicateField = Object.keys(err.keyPattern || {})[0] || 'resource';
      message = `Duplicate value for ${duplicateField}`;
    }

    const logPayload = {
      requestId: req.id,
      statusCode,
      code,
      method: req.method,
      path: req.originalUrl,
      err: statusCode >= 500 ? err : undefined
    };

    if (statusCode >= 500) {
      logger.error(logPayload, 'Unhandled server error');
    } else {
      logger.warn(logPayload, message);
    }

    const body = {
      error: {
        code,
        message,
        requestId: req.id
      }
    };

    if (details) {
      body.error.details = details;
    }

    res.status(statusCode).json(body);
  };
}
