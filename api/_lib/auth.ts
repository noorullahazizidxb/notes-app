import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { HttpError } from './http.js';

/** The value in .env.example: fine on a laptop, never anywhere else. */
const DEV_SECRET = 'dev-secret-change-in-production';
const MIN_SECRET_LENGTH = 32;
const BCRYPT_ROUNDS = 12;
const SESSION_SECONDS = 30 * 24 * 60 * 60;
export const SESSION_COOKIE = 'notes_session';

const isProduction = (): boolean => process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';

/** Throws unless a strong secret is set. Only `development` and `test` may fall back to the public one. */
export const jwtSecret = (): string => {
  const secret = process.env.JWT_SECRET?.trim() ?? '';
  if (['development', 'test'].includes(process.env.NODE_ENV ?? '')) return secret || DEV_SECRET;
  if (secret.length < MIN_SECRET_LENGTH || secret === DEV_SECRET) {
    throw new Error(`JWT_SECRET must be a random value of at least ${MIN_SECRET_LENGTH} characters.`);
  }
  return secret;
};

export const hashPassword = (password: string): Promise<string> => bcrypt.hash(password, BCRYPT_ROUNDS);

let placeholderHash: Promise<string> | undefined;

/** Always does the bcrypt work, so response time does not reveal whether an account has a password. */
export const verifyPassword = async (password: string, hash: string | null | undefined): Promise<boolean> => {
  placeholderHash ??= hashPassword('no-account-has-this-password');
  const matches = await bcrypt.compare(password, hash ?? (await placeholderHash));
  return Boolean(hash) && matches;
};

export const signToken = (userId: string): string =>
  jwt.sign({ sub: userId }, jwtSecret(), { expiresIn: SESSION_SECONDS });

const verifyToken = (token: string): string | null => {
  const secret = jwtSecret();
  try {
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
    return typeof payload === 'object' && typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
};

const readCookie = (req: VercelRequest, name: string): string | undefined => {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const separator = part.indexOf('=');
    if (separator > 0 && part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim();
  }
  return undefined;
};

/**
 * Bearer token (non-browser clients) or the session cookie (web). The web app also names the account
 * it believes it is writing to, because another tab can swap the shared cookie at any moment.
 */
export const requireAuth = (req: VercelRequest): string => {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : readCookie(req, SESSION_COOKIE);
  const userId = token ? verifyToken(token) : null;
  if (!userId) throw new HttpError(401, 'Please sign in to continue.', 'unauthenticated');
  const expected = req.headers['x-notes-user'];
  if (expected && expected !== userId) {
    throw new HttpError(409, 'You are signed in to a different account now.', 'account_changed');
  }
  return userId;
};

export const readRequestCookie = readCookie;

const sessionCookie = (req: VercelRequest, value: string, maxAge: number): string => {
  const secure = isProduction() || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${value}; Max-Age=${maxAge}; Path=/api; HttpOnly; SameSite=Lax${secure}`;
};

type UserRecord = { id: string; email: string; name: string | null; googleId: string | null };

export const toPublicUser = (user: UserRecord) => ({
  id: user.id,
  email: user.email,
  name: user.name,
  googleLinked: Boolean(user.googleId),
});

/** Sets the session cookie and returns the body every sign-in route answers with. */
export const startSession = (req: VercelRequest, res: VercelResponse, user: UserRecord, extraCookies: string[] = []) => {
  const token = signToken(user.id);
  const cookie = sessionCookie(req, token, SESSION_SECONDS);
  res.setHeader('Set-Cookie', extraCookies.length ? [cookie, ...extraCookies] : cookie);
  return { token, user: toPublicUser(user) };
};

export const endSession = (req: VercelRequest, res: VercelResponse): void => {
  res.setHeader('Set-Cookie', sessionCookie(req, '', 0));
};
