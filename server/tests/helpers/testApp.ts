import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../../src/app.js';
import { UserModel, type UserRole } from '../../src/modules/auth/user.model.js';

export const app = createApp();

export const PASSWORD = 'Passw0rd!';

/** Creates a user directly in the database and returns a supertest agent that carries their session cookie. */
export async function signedInAgent(role: UserRole = 'engineer', email = `${role}-${Date.now()}@example.com`) {
  await UserModel.create({ name: `Test ${role}`, email, role, passwordHash: await bcrypt.hash(PASSWORD, 4) });
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return agent;
}

export const validService = (overrides: Record<string, unknown> = {}) => ({
  name: 'payments-api',
  description: 'Card payments',
  environment: 'production',
  team: 'Payments',
  url: 'https://payments.example.com',
  thresholds: {
    cpu: { warning: 70, critical: 90 },
    memory: { warning: 75, critical: 90 },
    responseTimeMs: { warning: 500, critical: 1500 },
  },
  ...overrides,
});

export const normalProfile = { cpu: 30, memory: 40, responseTimeMs: 150, available: true };
