import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { allUsers, call, resetDb } from './fakes.js';
import { resetRateLimits } from '../_lib/rateLimit.js';
import google from '../auth/google/index.js';
import callback from '../auth/google/callback.js';
import link from '../auth/google/link.js';
import register from '../auth/register.js';

const verifyIdToken = vi.hoisted(() => vi.fn());
const getToken = vi.hoisted(() => vi.fn());

vi.mock('../_lib/prisma.js', async () => ({ prisma: (await import('./fakes.js')).db }));
vi.mock('google-auth-library', () => ({
  OAuth2Client: class {
    verifyIdToken = verifyIdToken;
    getToken = getToken;
  },
}));

const googleSays = (claims: Record<string, unknown>) =>
  verifyIdToken.mockResolvedValue({
    getPayload: () => ({ sub: 'g-1', email: 'sara@example.com', email_verified: true, name: 'Sara', ...claims }),
  });

const signIn = () => call(google, { body: { idToken: 'header.payload.signature' } });

beforeEach(() => {
  resetDb();
  resetRateLimits();
  verifyIdToken.mockReset();
  getToken.mockReset();
  getToken.mockResolvedValue({ tokens: { id_token: 'header.payload.signature' } });
  vi.stubEnv('GOOGLE_CLIENT_ID', 'web-id.apps.googleusercontent.com, android-id.apps.googleusercontent.com');
  vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret');
  vi.stubEnv('APP_URL', 'https://notes.test');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('POST /api/auth/google', () => {
  it('creates an account and answers like a normal login', async () => {
    googleSays({});

    const result = await signIn();

    expect(result.status).toBe(200);
    expect(result.body).toEqual({
      token: expect.any(String),
      user: { id: expect.any(String), email: 'sara@example.com', name: 'Sara', googleLinked: true },
    });
    expect(result.cookie).toMatch(/^notes_session=/);
  });

  it('accepts every configured client id as the audience', async () => {
    googleSays({});

    await signIn();

    expect(verifyIdToken).toHaveBeenCalledWith({
      idToken: 'header.payload.signature',
      audience: ['web-id.apps.googleusercontent.com', 'android-id.apps.googleusercontent.com'],
    });
  });

  it('returns the same account on the next sign-in', async () => {
    googleSays({});
    const first = await signIn();

    const second = await signIn();

    expect(second.body.user.id).toBe(first.body.user.id);
    expect(allUsers()).toHaveLength(1);
  });

  it('rejects a token that fails verification', async () => {
    verifyIdToken.mockRejectedValue(new Error('Wrong recipient'));

    const result = await signIn();

    expect(result.status).toBe(401);
    expect(allUsers()).toHaveLength(0);
  });

  it('rejects an unverified Google email', async () => {
    googleSays({ email_verified: false });

    const result = await signIn();

    expect(result.status).toBe(401);
    expect(allUsers()).toHaveLength(0);
  });

  it('does not attach to a password account with the same email (pre-registration takeover)', async () => {
    await call(register, { body: { email: 'sara@example.com', password: 'attacker-password' } });
    googleSays({});

    const result = await signIn();

    expect(result.status).toBe(409);
    expect(result.body.code).toBe('google_link_required');
    expect(result.cookie).toBe('');
    expect(allUsers()[0].googleId).toBeNull();
  });

  it('refuses a second Google identity for an email that already has one', async () => {
    googleSays({});
    await signIn();
    googleSays({ sub: 'g-2' });

    const result = await signIn();

    expect(result.status).toBe(409);
    expect(result.body.code).toBe('google_account_conflict');
  });

  it('answers 503 when no client id is configured', async () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', '');

    const result = await signIn();

    expect(result.status).toBe(503);
    expect(verifyIdToken).not.toHaveBeenCalled();
  });

  it('validates the body', async () => {
    const result = await call(google, { body: {} });

    expect(result.status).toBe(400);
  });
});

describe('POST /api/auth/google/link', () => {
  const linkWith = (cookie: string) => call(link, { body: { idToken: 'a.b.c' }, headers: { cookie } });

  it('requires a session', async () => {
    googleSays({});

    const result = await linkWith('');

    expect(result.status).toBe(401);
  });

  it('connects Google to the signed-in account, after which Google sign-in reaches it', async () => {
    const account = await call(register, { body: { email: 'sara@example.com', password: 'owner-password' } });
    googleSays({});

    const linked = await linkWith(account.cookie);
    const signedIn = await signIn();

    expect(linked.status).toBe(200);
    expect(linked.body.user.googleLinked).toBe(true);
    expect(signedIn.body.user.id).toBe(account.body.user.id);
  });

  it('refuses a Google account that already belongs to someone else', async () => {
    googleSays({ email: 'other@example.com' });
    await signIn();
    const account = await call(register, { body: { email: 'sara@example.com', password: 'owner-password' } });

    const result = await linkWith(account.cookie);

    expect(result.status).toBe(409);
  });
});

const setCookies = (result: { headers: Record<string, string | string[]> }): string[] => {
  const value = result.headers['set-cookie'];
  return value === undefined ? [] : Array.isArray(value) ? value : [value];
};

/** Starts the flow like a browser would and returns the cookie and state Google would echo back. */
const begin = async (intent?: 'link', cookie = '') => {
  const started = await call(google, { method: 'GET', query: intent ? { intent } : {}, headers: { cookie } });
  const url = new URL(String(started.headers.location));
  const stateCookie = setCookies(started)[0]?.split(';')[0] ?? '';
  return { started, url, stateCookie, state: url.searchParams.get('state') ?? '', nonce: url.searchParams.get('nonce') ?? '' };
};

const finish = (flow: Awaited<ReturnType<typeof begin>>, extra: Record<string, string> = {}, cookie = '') =>
  call(callback, {
    method: 'GET',
    query: { state: flow.state, code: 'auth-code', ...extra },
    headers: { cookie: [flow.stateCookie, cookie].filter(Boolean).join('; ') },
  });

describe('GET /api/auth/google (redirect flow)', () => {
  it('sends the browser to Google with a state, a nonce and the configured client', async () => {
    const { started, url, stateCookie } = await begin();

    expect(started.status).toBe(302);
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('client_id')).toBe('web-id.apps.googleusercontent.com');
    expect(url.searchParams.get('redirect_uri')).toBe('https://notes.test/api/auth/google/callback');
    expect(stateCookie).toMatch(/^notes_g_oauth=/);
    expect(String(setCookies(started)[0])).toMatch(/HttpOnly/);
  });

  it('sends the browser back to the sign-in page when Google is not configured', async () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', '');

    const started = await call(google, { method: 'GET' });

    expect(started.headers.location).toBe('https://notes.test/login?error=google_unavailable');
  });

  it('refuses to start a link for someone who is not signed in', async () => {
    const started = await call(google, { method: 'GET', query: { intent: 'link' } });

    expect(started.headers.location).toBe('https://notes.test/settings?google_error=unauthenticated');
  });
});

describe('GET /api/auth/google/callback', () => {
  it('signs in with a session cookie and creates the account on first use', async () => {
    const flow = await begin();
    googleSays({ nonce: flow.nonce });

    const result = await finish(flow);

    expect(result.headers.location).toBe('https://notes.test/auth/google/complete');
    expect(setCookies(result).some((c) => c.startsWith('notes_session=') && /HttpOnly/.test(c))).toBe(true);
    expect(allUsers()).toMatchObject([{ email: 'sara@example.com', googleId: 'g-1', password: null }]);
  });

  it('gives no session to someone who registered the email first with a password', async () => {
    await call(register, { body: { email: 'sara@example.com', password: 'attacker-password' } });
    const flow = await begin();
    googleSays({ nonce: flow.nonce });

    const result = await finish(flow);

    expect(result.headers.location).toBe('https://notes.test/login?error=google_link_required');
    expect(setCookies(result).some((c) => c.startsWith('notes_session='))).toBe(false);
    expect(allUsers()[0].googleId).toBeNull();
  });

  it('rejects a callback whose state does not match the one this browser started', async () => {
    const flow = await begin();
    googleSays({ nonce: flow.nonce });

    const result = await finish(flow, { state: 'forged' });

    expect(result.headers.location).toBe('https://notes.test/login?error=google_state_mismatch');
    expect(allUsers()).toHaveLength(0);
  });

  it('rejects a callback that arrives without the state cookie', async () => {
    const flow = await begin();
    googleSays({ nonce: flow.nonce });

    const result = await call(callback, { method: 'GET', query: { state: flow.state, code: 'auth-code' } });

    expect(result.headers.location).toBe('https://notes.test/login?error=google_state_mismatch');
  });

  it('rejects an ID token issued for a different nonce', async () => {
    const flow = await begin();
    googleSays({ nonce: 'replayed' });

    const result = await finish(flow);

    expect(result.headers.location).toBe('https://notes.test/login?error=google_invalid_token');
    expect(allUsers()).toHaveLength(0);
  });

  it('rejects an unverified Google email', async () => {
    const flow = await begin();
    googleSays({ nonce: flow.nonce, email_verified: false });

    const result = await finish(flow);

    expect(result.headers.location).toBe('https://notes.test/login?error=google_email_unverified');
    expect(allUsers()).toHaveLength(0);
  });

  it('reports a cancelled consent screen', async () => {
    const flow = await begin();

    const result = await finish(flow, { error: 'access_denied', code: '' });

    expect(result.headers.location).toBe('https://notes.test/login?error=google_cancelled');
  });

  it('connects Google to the signed-in account when the flow was started to link', async () => {
    const account = await call(register, { body: { email: 'sara@example.com', password: 'owner-password' } });
    const flow = await begin('link', account.cookie);
    googleSays({ nonce: flow.nonce });

    const result = await finish(flow, {}, account.cookie);

    expect(result.headers.location).toBe('https://notes.test/auth/google/complete?intent=link');
    expect(allUsers()[0].googleId).toBe('g-1');
  });

  it('does not link when the session ended during the Google round trip', async () => {
    const account = await call(register, { body: { email: 'sara@example.com', password: 'owner-password' } });
    const flow = await begin('link', account.cookie);
    googleSays({ nonce: flow.nonce });

    const result = await finish(flow);

    expect(result.headers.location).toBe('https://notes.test/settings?google_error=unauthenticated');
    expect(allUsers()[0].googleId).toBeNull();
  });
});
