import jwt from 'jsonwebtoken';
import { User } from '../../models/User.js';
import { Agent } from '../../models/Agent.js';
import { ForbiddenError, UnauthorizedError } from '../errors.js';
import {
  extractAgentKeyPrefix,
  verifyAgentCredential
} from '../security/crypto.js';

/**
 * Verify a JWT access token and ensure the backing user is active and matches tokenVersion.
 */
export async function verifyJwtAndResolveUser(token, jwtSecret) {
  if (!token) {
    throw new UnauthorizedError('Missing access token');
  }

  let payload;
  try {
    payload = jwt.verify(token, jwtSecret);
  } catch {
    throw new UnauthorizedError('Invalid or expired access token');
  }

  const user = await User.findById(payload.sub);
  if (!user || user.status !== 'active') {
    throw new UnauthorizedError('User account is inactive or does not exist');
  }

  if (payload.tv !== user.tokenVersion) {
    throw new UnauthorizedError('Session has been invalidated; please sign in again');
  }

  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    tokenVersion: user.tokenVersion
  };
}

/**
 * Create authentication and RBAC middlewares bound to server security config.
 */
export function createAuthMiddleware(config) {
  const authenticateJwt = async (req, _res, next) => {
    try {
      const authHeader = req.get('authorization') || '';
      if (!authHeader.startsWith('Bearer ')) {
        throw new UnauthorizedError('Missing or invalid Authorization header');
      }

      const token = authHeader.slice(7).trim();
      req.user = await verifyJwtAndResolveUser(token, config.jwtSecret);

      return next();
    } catch (err) {
      return next(err);
    }
  };

  const requireRoles = (...allowedRoles) => {
    return (req, _res, next) => {
      if (!req.user) {
        return next(new UnauthorizedError('Authentication required'));
      }
      if (!allowedRoles.includes(req.user.role)) {
        return next(
          new ForbiddenError('You do not have permission to perform this action')
        );
      }
      return next();
    };
  };

  const authenticateAgent = async (req, _res, next) => {
    try {
      const headerKey = req.get('x-agent-key');
      const authHeader = req.get('authorization') || '';
      const bearerKey = authHeader.startsWith('Bearer agk_')
        ? authHeader.slice(7).trim()
        : null;

      const rawKey = (headerKey || bearerKey || '').trim();
      if (!rawKey) {
        throw new UnauthorizedError('Agent API credential is required');
      }

      const prefix = extractAgentKeyPrefix(rawKey);
      if (!prefix) {
        throw new UnauthorizedError('Malformed agent API credential');
      }

      const candidates = await Agent.find({ apiKeyPrefix: prefix }).select('+apiKeyHash');
      let matchedAgent = null;
      for (const candidate of candidates) {
        const ok = await verifyAgentCredential(
          rawKey,
          candidate.apiKeyHash,
          config.agentKeyPepper
        );
        if (ok) {
          matchedAgent = candidate;
          break;
        }
      }

      if (!matchedAgent) {
        throw new UnauthorizedError('Invalid agent API credential');
      }

      if (matchedAgent.status !== 'active') {
        throw new ForbiddenError(`Agent is ${matchedAgent.status} and cannot authenticate`);
      }

      req.agent = matchedAgent;
      return next();
    } catch (err) {
      return next(err);
    }
  };

  /**
   * Accept either an Agent API credential (`X-Agent-Key` / `Bearer agk_...`)
   * or a Dashboard User JWT (`Bearer <jwt>`).
   */
  const authenticateJwtOrAgent = (req, res, next) => {
    const headerKey = req.get('x-agent-key');
    const authHeader = req.get('authorization') || '';
    if (headerKey || authHeader.startsWith('Bearer agk_')) {
      return authenticateAgent(req, res, next);
    }
    return authenticateJwt(req, res, next);
  };

  return {
    authenticateJwt,
    requireRoles,
    authenticateAgent,
    authenticateJwtOrAgent
  };
}
