import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, signedInAgent } from '../helpers/testApp.js';

describe('error handling and security middleware', () => {
  it('returns a consistent JSON error for unknown API routes', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'ROUTE_NOT_FOUND', message: 'Route GET /api/does-not-exist does not exist' } });
  });

  it('rejects malformed JSON with 400', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"email": ');
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Request body is not valid JSON');
  });

  it('rejects oversized bodies with 413', async () => {
    const agent = await signedInAgent();
    const res = await agent.post('/api/incidents').send({ title: 'x'.repeat(200_000) });
    expect(res.status).toBe(413);
  });

  it('sets security headers and hides the framework', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBeDefined();
  });

  it('reports health including database connectivity', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ status: 'ok', database: true });
  });

  it('only admins can pause the simulator', async () => {
    const engineer = await signedInAgent('engineer');
    expect((await engineer.patch('/api/simulation/simulator').send({ running: false })).status).toBe(403);
    const admin = await signedInAgent('admin');
    const res = await admin.patch('/api/simulation/simulator').send({ running: false });
    expect(res.status).toBe(200);
    expect(res.body.data.running).toBe(false);
  });

  it('rate-limits repeated failed logins', async () => {
    const attempts = [];
    for (let i = 0; i < 11; i += 1) {
      attempts.push(await request(app).post('/api/auth/login').send({ email: 'x@example.com', password: 'wrong-pass1' }));
    }
    expect(attempts.slice(0, 10).every((r) => r.status === 401)).toBe(true);
    expect(attempts[10]!.status).toBe(429);
    expect(attempts[10]!.body.error.code).toBe('RATE_LIMITED');
  });
});
