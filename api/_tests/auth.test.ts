import { beforeEach, describe, expect, it, vi } from 'vitest';
import { call, db, resetDb } from './fakes.js';
import { resetRateLimits } from '../_lib/rateLimit.js';
import register from '../auth/register.js';
import login from '../auth/login.js';
import logout from '../auth/logout.js';
import me from '../auth/me.js';
import jwt from 'jsonwebtoken';
import { jwtSecret } from '../_lib/auth.js';

vi.mock('../_lib/prisma.js', async () => ({ prisma: (await import('./fakes.js')).db }));

const credentials = { email: 'sara@example.com', password: 'correct-horse-9' };

beforeEach(() => {
  resetDb();
  resetRateLimits();
});

describe('register and login', () => {
  it('returns { token, user } and sets an httpOnly session cookie', async () => {
    const result = await call(register, { body: { ...credentials, name: 'Sara' } });

    expect(result.status).toBe(201);
    expect(result.body.token).toEqual(expect.any(String));
    expect(result.body.user).toEqual({ id: expect.any(String), email: credentials.email, name: 'Sara', googleLinked: false });
    expect(String(result.headers['set-cookie'])).toMatch(/^notes_session=.+HttpOnly.+SameSite=Lax/);
  });

  it('authenticates later requests from the cookie alone', async () => {
    const { cookie } = await call(register, { body: credentials });

    const result = await call(me, { method: 'GET', headers: { cookie } });

    expect(result.status).toBe(200);
    expect(result.body.user.email).toBe(credentials.email);
  });

  it('gives a bearer-token client the cookie so it can drop the stored token', async () => {
    const { body } = await call(register, { body: credentials });

    const result = await call(me, { method: 'GET', headers: { authorization: `Bearer ${body.token}` } });

    expect(result.status).toBe(200);
    expect(result.cookie).toMatch(/^notes_session=/);
  });

  it('rejects a wrong password with the same message as an unknown email', async () => {
    await call(register, { body: credentials });

    const wrong = await call(login, { body: { ...credentials, password: 'nope-nope-nope' } });
    const unknown = await call(login, { body: { email: 'nobody@example.com', password: 'nope-nope-nope' } });

    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('refuses a password login on a Google-only account', async () => {
    await db.user.create({ data: { email: credentials.email, googleId: 'g-1' } });

    const result = await call(login, { body: credentials });

    expect(result.status).toBe(401);
  });

  it('answers 409 when the email is already registered', async () => {
    await call(register, { body: credentials });

    const result = await call(register, { body: credentials });

    expect(result.status).toBe(409);
  });

  it('reports the first validation problem as a readable message', async () => {
    const result = await call(register, { body: { email: 'sara@example.com', password: 'short' } });

    expect(result.status).toBe(400);
    expect(result.body.error).toBe('Password must be at least 8 characters.');
  });

  it('rejects a body that is not declared as JSON, so a cross-site form cannot sign anyone in', async () => {
    const result = await call(login, {
      body: JSON.stringify(credentials),
      headers: { 'content-type': 'text/plain' },
    });

    expect(result.status).toBe(415);
  });

  it('limits repeated attempts for one email from one address', async () => {
    const attempt = () =>
      call(login, { body: credentials, headers: { 'x-forwarded-for': '203.0.113.7' } });
    for (let i = 0; i < 5; i += 1) expect((await attempt()).status).toBe(401);

    const blocked = await attempt(); // the 6th bad login within a minute

    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('does not leak internal error details', async () => {
    const failure = vi.spyOn(db.user, 'findUnique').mockRejectedValueOnce(new Error('connect ECONNREFUSED db:5432'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await call(login, { body: credentials });

    expect(result.status).toBe(500);
    expect(result.body.error).toBe('Something went wrong. Please try again.');
    failure.mockRestore();
    log.mockRestore();
  });
});

describe('session secret', () => {
  const strong = 'a-long-random-value-that-is-not-the-example-0123456789';

  it.each([
    ['unset', ''],
    ['shorter than 32 characters', 'too-short'],
    ['the value from .env.example', 'dev-secret-change-in-production'],
  ])('refuses to sign sessions in production when it is %s', (_name, value) => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('JWT_SECRET', value);

    expect(() => jwtSecret()).toThrow(/JWT_SECRET/);
    vi.unstubAllEnvs();
  });

  it('refuses when NODE_ENV is not set at all', () => {
    vi.stubEnv('NODE_ENV', '');
    vi.stubEnv('JWT_SECRET', '');

    expect(() => jwtSecret()).toThrow(/JWT_SECRET/);
    vi.unstubAllEnvs();
  });

  it('accepts a long random secret in production, and the example only in development and test', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('JWT_SECRET', strong);
    expect(jwtSecret()).toBe(strong);

    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('JWT_SECRET', '');
    expect(jwtSecret()).toBe('dev-secret-change-in-production');
    vi.unstubAllEnvs();
  });

  it('does not accept a token signed with the public example secret', async () => {
    const forged = jwt.sign({ sub: 'u1' }, 'dev-secret-change-in-production');
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('JWT_SECRET', strong);

    const result = await call(me, { method: 'GET', headers: { authorization: `Bearer ${forged}` } });

    expect(result.status).toBe(401);
    vi.unstubAllEnvs();
  });
});

describe('logout', () => {
  it('expires the session cookie', async () => {
    const result = await call(logout, { body: {} });

    expect(result.status).toBe(200);
    expect(String(result.headers['set-cookie'])).toMatch(/notes_session=;.*Max-Age=0/);
  });
});
