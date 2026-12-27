import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { VercelResponse } from '@vercel/node';
import { OAuth2Client, type TokenPayload } from 'google-auth-library';
import { HttpError } from './http.js';

export type GoogleIdentity = { sub: string; email: string; name: string | null };

export const STATE_COOKIE = 'notes_g_oauth';
const COOKIE_PATH = '/api/auth/google';
const GOOGLE_SCOPE = 'openid email profile';

/** `login` signs in or registers; `link` connects Google to the account that is already signed in. */
export type GoogleIntent = 'login' | 'link';

/** `GOOGLE_CLIENT_ID` may list several audiences (web, Android, iOS), separated by commas. */
const clientIds = (): string[] =>
  (process.env.GOOGLE_CLIENT_ID ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

/** Where the browser lands after Google. Read per call so tests and deploys can change it. */
export const appUrl = (): string => (process.env.APP_URL?.trim() || 'https://notes.devminds.net').replace(/\/+$/, '');

const redirectUri = (): string => process.env.GOOGLE_REDIRECT_URI?.trim() || `${appUrl()}/api/auth/google/callback`;

const unavailable = () => new HttpError(503, 'Google sign-in is not available right now.', 'google_unavailable');

/** Signature, audience, issuer and expiry are already checked; this requires a verified email. */
const toIdentity = (payload: TokenPayload | undefined): GoogleIdentity => {
  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    throw new HttpError(401, 'Your Google email is not verified, so we could not sign you in.', 'google_email_unverified');
  }
  return {
    sub: payload.sub,
    email: payload.email.trim().toLowerCase(),
    name: payload.name?.trim().slice(0, 64) || null,
  };
};

const invalidToken = () => new HttpError(401, 'Google sign-in failed. Please try again.', 'google_invalid_token');

/** For clients that already hold an ID token (mobile apps): POST /api/auth/google { idToken }. */
export const verifyGoogleIdToken = async (idToken: string): Promise<GoogleIdentity> => {
  const audience = clientIds();
  if (audience.length === 0) throw unavailable();

  let payload;
  try {
    payload = (await new OAuth2Client().verifyIdToken({ idToken, audience })).getPayload();
  } catch {
    throw invalidToken();
  }
  return toIdentity(payload);
};

export const randomToken = (): string => randomBytes(32).toString('base64url');

export const safeEqual = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
};

export const authorizeUrl = (state: string, nonce: string): string => {
  const [clientId] = clientIds();
  if (!clientId) throw unavailable();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: GOOGLE_SCOPE,
    state,
    nonce,
    prompt: 'select_account',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
};

/** Exchanges the code from the redirect and verifies the ID token, including the nonce. */
export const exchangeGoogleCode = async (code: string, nonce: string): Promise<GoogleIdentity> => {
  const [clientId] = clientIds();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) throw unavailable();
  const client = new OAuth2Client({ clientId, clientSecret, redirectUri: redirectUri() });

  let idToken: string | null | undefined;
  try {
    idToken = (await client.getToken(code)).tokens.id_token;
  } catch {
    throw invalidToken();
  }
  if (!idToken) throw invalidToken();

  let payload;
  try {
    payload = (await client.verifyIdToken({ idToken, audience: clientId })).getPayload();
  } catch {
    throw invalidToken();
  }
  if (!payload?.nonce || !safeEqual(payload.nonce, nonce)) throw invalidToken();
  return toIdentity(payload);
};

const secureFlag = (): string => (process.env.VERCEL === '1' || process.env.NODE_ENV === 'production' ? '; Secure' : '');

export const stateCookie = (value: string, maxAgeSec: number): string =>
  `${STATE_COOKIE}=${encodeURIComponent(value)}; Max-Age=${maxAgeSec}; Path=${COOKIE_PATH}; HttpOnly; SameSite=Lax${secureFlag()}`;

export const redirect = (res: VercelResponse, location: string, cookies: string[] = []): void => {
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  res.setHeader('Location', location);
  res.status(302).end();
};

/** Sends the browser back to the page that started the flow, with a code that page turns into a sentence. */
export const failRedirect = (res: VercelResponse, intent: GoogleIntent, code: string, cookies: string[] = []): void =>
  redirect(
    res,
    intent === 'link'
      ? `${appUrl()}/settings?google_error=${encodeURIComponent(code)}`
      : `${appUrl()}/login?error=${encodeURIComponent(code)}`,
    cookies,
  );
