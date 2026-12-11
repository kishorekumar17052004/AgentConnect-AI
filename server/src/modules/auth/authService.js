import jwt from 'jsonwebtoken';
import { User } from '../../models/User.js';
import { AuditLog } from '../../models/AuditLog.js';
import {
  ConflictError,
  ForbiddenError,
  UnauthorizedError
} from '../../shared/errors.js';
import { hashPassword, verifyPassword } from '../../shared/security/crypto.js';

function signAccessToken(user, config) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      tv: user.tokenVersion
    },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
}

export function createAuthService(config) {
  async function registerUser({ name, email, password, role = 'owner' }, requestId) {
    const existing = await User.findOne({ email });
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const passwordHash = await hashPassword(password, config.bcryptRounds);
    const user = await User.create({
      name,
      email,
      passwordHash,
      role
    });

    await AuditLog.create({
      actorType: 'user',
      actorId: user._id,
      action: 'user.registered',
      resourceType: 'user',
      resourceId: user._id,
      requestId,
      metadata: { role: user.role }
    });

    const accessToken = signAccessToken(user, config);
    return { user: user.toJSON(), accessToken };
  }

  async function loginUser({ email, password }, requestId) {
    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const passwordMatches = await verifyPassword(password, user.passwordHash);
    if (!passwordMatches) {
      throw new UnauthorizedError('Invalid email or password');
    }

    if (user.status !== 'active') {
      throw new ForbiddenError(`Account is ${user.status}`);
    }

    await AuditLog.create({
      actorType: 'user',
      actorId: user._id,
      action: 'user.logged_in',
      resourceType: 'user',
      resourceId: user._id,
      requestId
    });

    const accessToken = signAccessToken(user, config);
    return { user: user.toJSON(), accessToken };
  }

  async function logoutUser(userId, requestId) {
    await User.findByIdAndUpdate(userId, { $inc: { tokenVersion: 1 } });

    await AuditLog.create({
      actorType: 'user',
      actorId: userId,
      action: 'user.logged_out',
      resourceType: 'user',
      resourceId: userId,
      requestId
    });
  }

  async function getCurrentUser(userId) {
    const user = await User.findById(userId);
    if (!user) {
      throw new UnauthorizedError('User not found');
    }
    return user.toJSON();
  }

  return {
    registerUser,
    loginUser,
    logoutUser,
    getCurrentUser
  };
}
