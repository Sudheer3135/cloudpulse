import { z } from 'zod';

/**
 * All configuration comes from environment variables and is validated once at startup.
 * If something required is missing or malformed the process exits with a clear message
 * instead of failing later in an obscure way.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required').default('mongodb://127.0.0.1:27017/cloudpulse'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters long'),
  JWT_EXPIRES_IN_HOURS: z.coerce.number().int().positive().max(168).default(12),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  // Secure cookies are only sent over HTTPS. Defaults to true in production; set to "false" only for
  // a local plain-HTTP production run (e.g. docker compose on http://localhost).
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  // Whether anyone can create an (engineer) account from the sign-up page. Defaults to closed in
  // production, where accounts are provisioned by an administrator, and open elsewhere for demos.
  ALLOW_REGISTRATION: z.enum(['true', 'false']).optional(),
  SIMULATION_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  SIMULATION_INTERVAL_MS: z.coerce.number().int().min(2000).default(15000),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`);
    console.error(`Invalid environment configuration:\n${problems.join('\n')}`);
    console.error('Copy .env.example to .env and fill in the values.');
    process.exit(1);
  }
  return parsed.data;
}

export const env = loadEnv();
export const isProduction = env.NODE_ENV === 'production';
export const cookieSecure = env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : isProduction;

/** Read on every request (not cached) so tests and operators see the current setting. */
export function isRegistrationOpen(): boolean {
  return env.ALLOW_REGISTRATION ? env.ALLOW_REGISTRATION === 'true' : !isProduction;
}
