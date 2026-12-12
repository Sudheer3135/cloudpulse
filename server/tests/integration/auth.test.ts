import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, signedInAgent } from '../helpers/testApp.js';
import { UserModel } from '../../src/modules/auth/user.model.js';
import { env } from '../../src/config/env.js';

const newUser = { name: 'Sam Lee', email: 'Sam.Lee@Example.com', password: 'Secur3pass' };

describe('POST /api/auth/register', () => {
  it('creates an engineer, hashes the password and starts an httpOnly session', async () => {
    const res = await request(app).post('/api/auth/register').send(newUser);

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ name: 'Sam Lee', email: 'sam.lee@example.com', role: 'engineer' });
    expect(res.body.data.passwordHash).toBeUndefined();

    const cookie = res.headers['set-cookie']?.[0] ?? '';
    expect(cookie).toMatch(/^cp_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);

    const stored = await UserModel.findOne({ email: 'sam.lee@example.com' }).select('+passwordHash').lean();
    expect(stored?.passwordHash).toMatch(/^\$2[aby]\$/); // bcrypt hash, never the plain password
    expect(stored?.passwordHash).not.toContain(newUser.password);
  });

  it('ignores an attempt to self-register as admin', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...newUser, role: 'admin' });
    expect(res.status).toBe(201);
    expect(res.body.data.role).toBe('engineer');
  });

  it('rejects a duplicate email with 409', async () => {
    await request(app).post('/api/auth/register').send(newUser);
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...newUser, email: 'sam.lee@example.com' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('returns field-level validation errors', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'S', email: 'not-an-email', password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const fields = res.body.error.details.map((d: { field: string }) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['name', 'email', 'password']));
  });
});

describe('POST /api/auth/login', () => {
  it('signs in with correct credentials (email is case-insensitive)', async () => {
    await request(app).post('/api/auth/register').send(newUser);
    const res = await request(app).post('/api/auth/login').send({ email: 'SAM.LEE@example.com', password: newUser.password });
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe('sam.lee@example.com');
    expect(res.headers['set-cookie']?.[0]).toMatch(/^cp_session=/);
  });

  it('gives the same 401 for a wrong password and an unknown email', async () => {
    await request(app).post('/api/auth/register').send(newUser);
    const wrongPassword = await request(app).post('/api/auth/login').send({ email: newUser.email, password: 'Wrong1234' });
    const unknownEmail = await request(app).post('/api/auth/login').send({ email: 'nobody@example.com', password: 'Wrong1234' });

    for (const res of [wrongPassword, unknownEmail]) {
      expect(res.status).toBe(401);
      expect(res.body.error).toEqual({ code: 'INVALID_CREDENTIALS', message: 'Incorrect email or password' });
    }
  });

  it('rejects NoSQL operator injection in the login body', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: { $gt: '' }, password: { $gt: '' } });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('session', () => {
  it('GET /me returns the current user only with a valid session', async () => {
    const agent = await signedInAgent('admin', 'boss@example.com');
    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.data).toMatchObject({ email: 'boss@example.com', role: 'admin' });

    expect((await request(app).get('/api/auth/me')).status).toBe(401);
  });

  it('rejects a tampered token', async () => {
    const res = await request(app).get('/api/services').set('Cookie', 'cp_session=eyJhbGciOiJIUzI1NiJ9.e30.forged');
    expect(res.status).toBe(401);
  });

  it('rejects a valid token whose user no longer exists', async () => {
    const agent = await signedInAgent('engineer', 'gone@example.com');
    await UserModel.deleteOne({ email: 'gone@example.com' });
    expect((await agent.get('/api/services')).status).toBe(401);
  });

  it('logout clears the cookie so protected routes return 401 again', async () => {
    const agent = await signedInAgent();
    const res = await agent.post('/api/auth/logout');
    expect(res.status).toBe(204);
    expect(res.headers['set-cookie']?.[0]).toMatch(/cp_session=;/);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('protects every data route', async () => {
    for (const path of ['/api/services', '/api/incidents', '/api/activity', '/api/dashboard/summary', '/api/simulation']) {
      expect((await request(app).get(path)).status, path).toBe(401);
    }
  });
});

describe('self-registration setting (ALLOW_REGISTRATION)', () => {
  it('is open outside production by default, and the sign-in page can ask', async () => {
    const res = await request(app).get('/api/auth/options');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { registration: true } });
  });

  it('when turned off, refuses sign-ups with 403 and creates no account', async () => {
    const previous = env.ALLOW_REGISTRATION;
    env.ALLOW_REGISTRATION = 'false';
    try {
      expect((await request(app).get('/api/auth/options')).body).toEqual({ data: { registration: false } });

      const res = await request(app).post('/api/auth/register').send(newUser);
      expect(res.status).toBe(403);
      expect(res.body.error).toMatchObject({ code: 'FORBIDDEN', message: expect.stringContaining('Self-registration is disabled') });
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(await UserModel.countDocuments()).toBe(0);
    } finally {
      env.ALLOW_REGISTRATION = previous;
    }
  });

  it('existing accounts can still sign in when registration is off', async () => {
    await request(app).post('/api/auth/register').send(newUser);
    const previous = env.ALLOW_REGISTRATION;
    env.ALLOW_REGISTRATION = 'false';
    try {
      const res = await request(app).post('/api/auth/login').send({ email: newUser.email, password: newUser.password });
      expect(res.status).toBe(200);
    } finally {
      env.ALLOW_REGISTRATION = previous;
    }
  });
});
