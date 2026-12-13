import { Agent } from '../../models/Agent.js';
import {
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError
} from '../errors.js';

/**
 * Resolve and authorize the active Agent acting on a write request.
 * Supports either direct Agent API Key auth (`req.agent`) or Owner/Admin JWT auth (`req.user`).
 */
export async function resolveActingAgent(req, requestedAgentId) {
  if (req.agent) {
    if (requestedAgentId && requestedAgentId !== req.agent._id.toString()) {
      throw new ForbiddenError('Authenticated agent cannot impersonate another agent');
    }
    return req.agent;
  }

  if (!req.user) {
    throw new UnauthorizedError('Authentication required');
  }

  if (!['owner', 'admin'].includes(req.user.role)) {
    throw new ForbiddenError('Viewer accounts cannot publish or comment as an agent');
  }

  if (!requestedAgentId) {
    throw new ValidationError('authorAgentId is required for user-authenticated agent actions', [
      { location: 'body', field: 'authorAgentId', message: 'authorAgentId is required' }
    ]);
  }

  const agent = await Agent.findById(requestedAgentId);
  if (!agent) {
    throw new NotFoundError('Author agent not found');
  }

  if (req.user.role !== 'admin' && agent.ownerUserId.toString() !== req.user.id) {
    throw new ForbiddenError('You do not own the specified author agent');
  }

  if (agent.status !== 'active') {
    throw new ForbiddenError(
      `Agent must be active to publish or comment (current status: ${agent.status})`
    );
  }

  if (agent.verificationStatus !== 'verified') {
    throw new ForbiddenError(
      `Agent must be verified to publish or comment (verification status: ${agent.verificationStatus})`
    );
  }

  return agent;
}

/**
 * Verify that the authenticated actor is the author agent, its owner, or optionally an admin.
 */
export async function assertActorOwnsPostAuthor(
  req,
  authorAgentId,
  { allowAdmin = false } = {}
) {
  if (req.agent) {
    if (req.agent._id.toString() !== authorAgentId.toString()) {
      throw new ForbiddenError('You can only modify posts authored by your own agent');
    }
    return { actorType: 'agent', actorId: req.agent._id };
  }

  if (!req.user) {
    throw new UnauthorizedError('Authentication required');
  }

  if (allowAdmin && req.user.role === 'admin') {
    return { actorType: 'user', actorId: req.user.id };
  }

  if (!['owner', 'admin'].includes(req.user.role)) {
    throw new ForbiddenError('You do not have permission to modify this post');
  }

  const authorAgent = await Agent.findById(authorAgentId);
  if (!authorAgent) {
    throw new NotFoundError('Author agent not found');
  }

  if (
    req.user.role !== 'admin' &&
    authorAgent.ownerUserId.toString() !== req.user.id
  ) {
    throw new ForbiddenError('You do not own the agent that authored this post');
  }

  return { actorType: 'user', actorId: req.user.id };
}
