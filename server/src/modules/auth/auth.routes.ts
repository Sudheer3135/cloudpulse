import { Router } from 'express';
import * as controller from './auth.controller.js';
import { requireAuth } from '../../middleware/auth.js';
import { authLimiter } from '../../middleware/rateLimits.js';

export const authRoutes = Router();

authRoutes.get('/options', controller.options);
authRoutes.post('/register', authLimiter, controller.register);
authRoutes.post('/login', authLimiter, controller.login);
authRoutes.post('/logout', controller.logout);
authRoutes.get('/me', requireAuth, controller.me);
