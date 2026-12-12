import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { UserModel, toPublicUser } from './user.model.js';
import { loginSchema, registerSchema } from './auth.schemas.js';
import { SESSION_COOKIE, sessionCookieOptions, signToken } from './token.js';
import { validate } from '../../utils/validate.js';
import { AppError } from '../../utils/AppError.js';
import { env, isRegistrationOpen } from '../../config/env.js';

// 12 rounds is ~250ms per hash: slow enough to resist brute force. Tests use the minimum to stay fast.
const BCRYPT_ROUNDS = env.NODE_ENV === 'test' ? 4 : 12;
// Compared against when the email does not exist, so a failed login takes the same time
// whether or not the account exists (prevents discovering registered emails by timing).
const DUMMY_HASH = bcrypt.hashSync('cloudpulse-timing-guard', BCRYPT_ROUNDS);

function startSession(res: Response, userId: string, role: 'admin' | 'engineer') {
  res.cookie(SESSION_COOKIE, signToken(userId, role), sessionCookieOptions());
}

/** Public: what the sign-in page may offer. Exposes no secrets. */
export function options(_req: Request, res: Response) {
  res.json({ data: { registration: isRegistrationOpen() } });
}

export async function register(req: Request, res: Response) {
  if (!isRegistrationOpen()) {
    throw AppError.forbidden('Self-registration is disabled. Ask an administrator to create an account for you.');
  }
  const input = validate(registerSchema, req.body);
  if (await UserModel.exists({ email: input.email })) {
    throw AppError.conflict('An account with this email already exists');
  }
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  // Self-registered users are always engineers; admin is granted only by seed data / database.
  const user = await UserModel.create({ name: input.name, email: input.email, passwordHash, role: 'engineer' });
  startSession(res, user.id, 'engineer');
  res.status(201).json({ data: toPublicUser(user) });
}

export async function login(req: Request, res: Response) {
  const input = validate(loginSchema, req.body);
  const user = await UserModel.findOne({ email: input.email }).select('+passwordHash');
  const passwordOk = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !passwordOk) {
    // Same message for "no such user" and "wrong password".
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
  }
  startSession(res, user.id, user.role);
  res.json({ data: toPublicUser(user) });
}

export function logout(_req: Request, res: Response) {
  const { maxAge: _maxAge, ...options } = sessionCookieOptions();
  res.clearCookie(SESSION_COOKIE, options);
  res.status(204).end();
}

export function me(req: Request, res: Response) {
  res.json({ data: req.user });
}
