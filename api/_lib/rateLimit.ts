import { timingSafeEqual } from 'node:crypto';
import type { VercelRequest } from '@vercel/node';
import { HttpError } from './http.js';

/**
 * Fixed-window limiter held in memory. Counts are per server instance, which is exact for the
 * single Node server and best-effort on serverless.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();
const MAX_BUCKETS = 10_000;

export const MINUTE = 60_000;

export const rateLimit = (key: string, limit: number, windowMs: number, now = Date.now()): void => {
  if (buckets.size >= MAX_BUCKETS) {
    for (const [name, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(name);
    // Still full: drop the oldest, so a flood of new keys cannot reset every counter at once. Counts
    // kept per account go last: they are what still holds when an attacker changes address.
    for (const perAccount of [false, true]) {
      for (const name of buckets.keys()) {
        if (buckets.size < MAX_BUCKETS * 0.9) break;
        if (name.startsWith('login:email:') === perAccount) buckets.delete(name);
      }
    }
  }

  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }

  bucket.count += 1;
  if (bucket.count > limit) {
    throw new HttpError(429, 'Too many attempts. Please wait a few minutes and try again.', 'rate_limited', {
      'Retry-After': String(Math.ceil((bucket.resetAt - now) / 1000)),
    });
  }
};

export const resetRateLimits = (): void => buckets.clear();

const firstValue = (header: string | string[] | undefined): string | undefined => {
  const raw = Array.isArray(header) ? header[0] : header;
  return raw?.split(',')[0]?.trim() || undefined;
};

/** When the proxy and API share `PROXY_SHARED_SECRET`, only the proxy may name the client's address. */
const fromProxy = (req: VercelRequest): boolean => {
  const secret = process.env.PROXY_SHARED_SECRET?.trim();
  if (!secret) return true;
  const sent = Buffer.from(String(req.headers['x-notes-proxy-secret'] ?? ''));
  const expected = Buffer.from(secret);
  return sent.length === expected.length && timingSafeEqual(sent, expected);
};

/**
 * Best available client address. A direct caller can forge these headers (the proxy one not when
 * the shared secret is set), so per-account limits do not rely on the address alone.
 */
export const clientIp = (req: VercelRequest): string =>
  (fromProxy(req) ? firstValue(req.headers['x-notes-client-ip']) : undefined) ??
  firstValue(req.headers['x-forwarded-for']) ??
  req.socket?.remoteAddress ??
  'unknown';
