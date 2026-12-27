import { beforeEach, describe, expect, it, vi } from 'vitest';
import { call, resetDb } from './fakes.js';
import { MINUTE, rateLimit, resetRateLimits } from '../_lib/rateLimit.js';
import { sanitizeContent } from '../_lib/notes.js';
import register from '../auth/register.js';
import notes from '../notes/index.js';

vi.mock('../_lib/prisma.js', async () => ({ prisma: (await import('./fakes.js')).db }));

let cookie = '';

beforeEach(async () => {
  resetDb();
  resetRateLimits();
  cookie = (await call(register, { body: { email: 'sara@example.com', password: 'long-enough-password' } })).cookie;
});

describe('a request naming another account', () => {
  it('is refused before anything is written', async () => {
    const result = await call(notes, { body: { title: 'x' }, headers: { cookie, 'x-notes-user': 'someone-else' } });

    expect(result.status).toBe(409);
    expect(result.body).toMatchObject({ code: 'account_changed' });
  });
});

describe('text a database cannot store', () => {
  it('loses its NUL characters instead of failing the save', async () => {
    const result = await call(notes, { body: { title: 'a\u0000b', content: '<p>c\u0000d</p>' }, headers: { cookie } });

    expect(result.body).toMatchObject({ note: { title: 'ab', content: '<p>cd</p>' } });
  });
});

describe('creating a note that already has a date', () => {
  it('keeps the date, so a restored or offline note does not look new', async () => {
    const result = await call(notes, { body: { title: 'x', createdAt: '2025-03-04T05:06:07.000Z' }, headers: { cookie } });

    expect(result.body).toMatchObject({ note: { createdAt: '2025-03-04T05:06:07.000Z' } });
  });
});

describe('a flood of new addresses', () => {
  it('does not reset the failed sign-in count of an account', () => {
    const attempt = () => rateLimit('login:email:sara@example.com', 3, 60 * MINUTE);
    attempt();
    attempt();
    attempt();

    for (let i = 0; i < 12_000; i += 1) rateLimit(`login:ip:${i}`, 50, 15 * MINUTE);

    expect(attempt).toThrow('Too many attempts');
  });
});

/**
 * The published bypasses of the pinned sanitize-html (newer releases are ESM-only and broke the
 * API on Vercel). None gets through this allowlist; this keeps it that way.
 */
describe('known sanitiser bypasses', () => {
  it.each([
    '<p>x</p></textarea/><img src=x onerror=alert(1)>',
    '<textarea></textarea/><img src=x onerror=alert(1)></textarea>',
    '<xmp></textarea/><img src=x onerror=alert(1)></xmp>',
    '<textarea><a href="x"></textarea/><script>alert(1)</script>',
    '<noscript><p></noscript><img src=x onerror=alert(1)>',
    '<option><textarea></option><img src=x onerror=alert(1)></textarea>',
    '<a href="java\tscript:alert(1)">t</a>',
    '<meta http-equiv="refresh" content="0;url=javascript:alert(1)">',
    '<svg><a><animate attributeName="xlink:href:x" values="javascript:alert(1)"/></a></svg>',
  ])('%s', (payload) => {
    expect(sanitizeContent(payload)).not.toMatch(/<(img|script|svg|meta|animate)|javascript:|onerror/i);
  });
});
