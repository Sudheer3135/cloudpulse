import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import path from 'node:path';
import fs from 'node:fs';
import { cookieSecure, env } from './config/env.js';
import { requireAuth } from './middleware/auth.js';
import { apiLimiter } from './middleware/rateLimits.js';
import { requestLogger } from './middleware/requestLogger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { serviceRoutes } from './modules/services/service.routes.js';
import { incidentRoutes } from './modules/incidents/incident.routes.js';
import { activityRoutes } from './modules/activity/activity.routes.js';
import { dashboardRoutes } from './modules/dashboard/dashboard.routes.js';
import { createSimulationRoutes } from './modules/simulation/simulation.routes.js';

interface AppOptions {
  /** Folder with the built React app to serve (production). */
  clientDistDir?: string;
}

/** Builds the Express app without starting it, so tests can drive it with supertest. */
export function createApp(options: AppOptions = {}) {
  const app = express();
  app.disable('x-powered-by');
  // Behind one reverse proxy (Render, Railway, Docker + nginx) req.ip should be the client, for rate limits.
  app.set('trust proxy', 1);

  app.use(
    helmet({
      // Only ask browsers to upgrade to HTTPS when we actually serve over HTTPS.
      contentSecurityPolicy: { directives: { upgradeInsecureRequests: cookieSecure ? [] : null } },
    }),
  );
  app.use(cors({ origin: env.CLIENT_ORIGIN.split(',').map((o) => o.trim()), credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  if (env.NODE_ENV !== 'test') app.use(requestLogger);

  const api = express.Router();
  api.get('/health', (_req, res) => {
    const dbConnected = mongoose.connection.readyState === 1;
    res.status(dbConnected ? 200 : 503).json({ data: { status: dbConnected ? 'ok' : 'degraded', database: dbConnected } });
  });
  api.use('/auth', authRoutes);
  // Everything below requires a signed-in user.
  api.use('/services', requireAuth, serviceRoutes);
  api.use('/incidents', requireAuth, incidentRoutes);
  api.use('/activity', requireAuth, activityRoutes);
  api.use('/dashboard', requireAuth, dashboardRoutes);
  api.use('/simulation', requireAuth, createSimulationRoutes(env.SIMULATION_INTERVAL_MS));
  api.use(notFoundHandler);

  app.use('/api', apiLimiter, api);

  // In production the same server also serves the React build, so the app runs on a single port.
  const distDir = options.clientDistDir;
  if (distDir && fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    // Client-side routes (/incidents/123) all load index.html; React Router takes over from there.
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
