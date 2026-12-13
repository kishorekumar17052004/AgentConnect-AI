import { User } from '../../models/User.js';
import { AuditLog } from '../../models/AuditLog.js';
import { hashPassword } from '../../shared/security/crypto.js';

/**
 * Provision or promote a bootstrap administrator when explicitly configured via
 * ADMIN_BOOTSTRAP_EMAIL + ADMIN_BOOTSTRAP_PASSWORD (or explicit CLI options).
 * Never uses hardcoded credentials.
 */
export async function ensureBootstrapAdmin(config, logger = null, options = {}) {
  const email = (options.email ?? config.adminBootstrapEmail ?? '').trim().toLowerCase();
  const password = options.password ?? config.adminBootstrapPassword ?? '';
  const name = (options.name ?? config.adminBootstrapName ?? 'Platform Administrator').trim();
  const promoteOnly = Boolean(options.promoteOnly);

  if (!email) {
    return { provisioned: false, reason: 'email_not_configured' };
  }

  const existing = await User.findOne({ email }).select('+passwordHash');
  if (existing) {
    let changed = false;
    if (existing.role !== 'admin') {
      existing.role = 'admin';
      changed = true;
    }
    if (existing.status !== 'active') {
      existing.status = 'active';
      changed = true;
    }
    if (!promoteOnly && password && options.resetPassword === true) {
      existing.passwordHash = await hashPassword(password, config.bcryptRounds || 10);
      existing.tokenVersion += 1;
      changed = true;
    }

    if (!changed) {
      return {
        provisioned: false,
        reason: 'already_admin',
        user: existing.toJSON()
      };
    }

    await existing.save();
    await AuditLog.create({
      actorType: 'system',
      actorId: existing._id,
      action: 'admin.provisioned',
      resourceType: 'user',
      resourceId: existing._id,
      metadata: {
        mode: 'promoted',
        email: existing.email,
        role: existing.role
      }
    });

    if (logger) {
      logger.info({ email: existing.email, userId: existing._id.toString() }, 'Promoted administrator account');
    }

    return {
      provisioned: true,
      mode: 'promoted',
      user: existing.toJSON()
    };
  }

  if (promoteOnly) {
    throw new Error(`Cannot promote '${email}': user account does not exist`);
  }

  if (!password || password.length < 8) {
    return { provisioned: false, reason: 'password_not_configured' };
  }

  const passwordHash = await hashPassword(password, config.bcryptRounds || 10);
  const created = await User.create({
    name,
    email,
    passwordHash,
    role: 'admin',
    status: 'active'
  });

  await AuditLog.create({
    actorType: 'system',
    actorId: created._id,
    action: 'admin.provisioned',
    resourceType: 'user',
    resourceId: created._id,
    metadata: {
      mode: 'created',
      email: created.email,
      role: created.role
    }
  });

  if (logger) {
    logger.info({ email: created.email, userId: created._id.toString() }, 'Created bootstrap administrator account');
  }

  return {
    provisioned: true,
    mode: 'created',
    user: created.toJSON()
  };
}
