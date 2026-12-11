import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env, isProduction } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { createApp } from './app.js';
import { startSimulator, stopSimulator } from './modules/simulation/simulator.js';

const here = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  await connectDatabase(env.MONGODB_URI);
  console.info('Connected to MongoDB');

  const app = createApp({ clientDistDir: isProduction ? path.resolve(here, '../../client/dist') : undefined });
  const server = app.listen(env.PORT, () => {
    console.info(`CloudPulse API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });

  if (env.SIMULATION_ENABLED) {
    startSimulator(env.SIMULATION_INTERVAL_MS);
    console.info(`Simulated monitoring running every ${env.SIMULATION_INTERVAL_MS / 1000}s`);
  }

  // Graceful shutdown: stop taking requests, stop the simulator, then close the DB connection.
  const shutdown = (signal: string) => {
    console.info(`${signal} received, shutting down`);
    stopSimulator();
    server.close(() => {
      void disconnectDatabase().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('Failed to start CloudPulse:', err instanceof Error ? err.message : err);
  process.exit(1);
});
