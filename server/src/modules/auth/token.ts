import jwt from 'jsonwebtoken';
import type { CookieOptions } from 'express';
import { cookieSecure, env } from '../../config/env.js';
import type { UserRole } from './user.model.js';

export const SESSION_COOKIE = 'cp_session';

interface TokenPayload {
  sub: string;
  role: UserRole;
}

export function signToken(userId: string, role: UserRole): string {
  return jwt.sign({ role }, env.JWT_SECRET, {
    subject: userId,
    expiresIn: `${env.JWT_EXPIRES_IN_HOURS}h`,
    algorithm: 'HS256',
  });
}

/** Returns the payload, or null when the token is missing, expired, tampered with or malformed. */
export function verifyToken(token: string): TokenPayload | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof payload === 'string' || !payload.sub) return null;
    return { sub: payload.sub, role: payload.role as UserRole };
  } catch {
    return null;
  }
}

/**
 * The JWT lives in an httpOnly cookie so page JavaScript (and therefore an XSS payload) cannot read it.
 * SameSite=Lax stops the browser from attaching it to cross-site POST/PATCH/DELETE requests (CSRF).
 */
export function sessionCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: env.JWT_EXPIRES_IN_HOURS * 60 * 60 * 1000,
  };
}
