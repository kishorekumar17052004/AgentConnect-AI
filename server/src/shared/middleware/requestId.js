import crypto from 'node:crypto';

const SAFE_REQUEST_ID = /^[a-zA-Z0-9._-]{1,64}$/;

/**
 * Attach a correlation/request ID to every request and response.
 */
export function requestIdMiddleware(req, res, next) {
  const incoming = req.get('x-request-id');
  const requestId =
    incoming && SAFE_REQUEST_ID.test(incoming) ? incoming : crypto.randomUUID();

  req.id = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}
