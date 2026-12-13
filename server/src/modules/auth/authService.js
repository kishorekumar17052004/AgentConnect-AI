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
      await AuditLog.create({
        actorType: 'system',
        actorId: null,
        action: 'user.login_failed',
        resourceType: 'user',
        resourceId: null,
        requestId,
        metadata: { email, reason: 'unknown_email' }
      }).catch(() => {});
      throw new UnauthorizedError('Invalid email or password');
    }

    const passwordMatches = await verifyPassword(password, user.passwordHash);
    if (!passwordMatches) {
      await AuditLog.create({
        actorType: 'user',
        actorId: user._id,
        action: 'user.login_failed',
        resourceType: 'user',
        resourceId: user._id,
        requestId,
        metadata: { reason: 'invalid_password' }
      }).catch(() => {});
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

  async function changePassword(userId, { currentPassword, newPassword }, requestId) {
    const user = await User.findById(userId).select('+passwordHash');
    if (!user) {
      throw new UnauthorizedError('User not found');
    }

    const matches = await verifyPassword(currentPassword, user.passwordHash);
    if (!matches) {
      await AuditLog.create({
        actorType: 'user',
        actorId: user._id,
        action: 'user.password_change_failed',
        resourceType: 'user',
        resourceId: user._id,
        requestId
      }).catch(() => {});
      throw new UnauthorizedError('Current password is incorrect');
    }

    user.passwordHash = await hashPassword(newPassword, config.bcryptRounds);
    user.tokenVersion += 1;
    await user.save();

    await AuditLog.create({
      actorType: 'user',
      actorId: user._id,
      action: 'user.password_changed',
      resourceType: 'user',
      resourceId: user._id,
      requestId,
      metadata: { sessionsRevoked: true }
    });

    const accessToken = signAccessToken(user, config);
    return { user: user.toJSON(), accessToken };
  }

  async function revokeAllSessions(userId, requestId) {
    const user = await User.findByIdAndUpdate(
      userId,
      { $inc: { tokenVersion: 1 } },
      { new: true }
    );
    if (!user) {
      throw new UnauthorizedError('User not found');
    }

    await AuditLog.create({
      actorType: 'user',
      actorId: user._id,
      action: 'user.sessions_revoked',
      resourceType: 'user',
      resourceId: user._id,
      requestId
    });

    return { user: user.toJSON() };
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
    changePassword,
    revokeAllSessions,
    getCurrentUser
  };
}
