import type { RequestHandler } from 'express';
import { AppError } from '../utils/AppError.js';
import { SESSION_COOKIE, verifyToken } from '../modules/auth/token.js';
import { UserModel, toPublicUser, type PublicUser, type UserRole } from '../modules/auth/user.model.js';
import type { Actor } from '../utils/actor.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: PublicUser;
    }
  }
}

/**
 * Requires a valid session cookie. The user is re-loaded from the database on every request so a
 * deleted account or changed role takes effect immediately, not only when the token expires.
 */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  const payload = typeof token === 'string' ? verifyToken(token) : null;
  if (!payload) throw AppError.unauthorized('Your session has expired. Please sign in again.');

  const user = await UserModel.findById(payload.sub);
  if (!user) throw AppError.unauthorized('Your session is no longer valid. Please sign in again.');

  req.user = toPublicUser(user);
  next();
};

export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      throw AppError.forbidden(`Only ${roles.join(' or ')} users can perform this action`);
    }
    next();
  };
}

/** The signed-in user as an Actor for timelines and the activity log. */
export function actorFrom(user: PublicUser | undefined): Actor {
  if (!user) throw AppError.unauthorized();
  return { id: user.id, name: user.name };
}
