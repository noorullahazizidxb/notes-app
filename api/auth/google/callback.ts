import type { VercelRequest } from '@vercel/node';
import { HttpError, handle } from '../../_lib/http.js';
import { readRequestCookie, requireAuth, startSession } from '../../_lib/auth.js';
import {
  STATE_COOKIE,
  appUrl,
  exchangeGoogleCode,
  failRedirect,
  redirect,
  safeEqual,
  stateCookie,
  type GoogleIntent,
} from '../../_lib/google.js';
import { linkGoogleUser, resolveGoogleUser } from '../../_lib/accounts.js';
import { MINUTE, clientIp, rateLimit } from '../../_lib/rateLimit.js';

const first = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value);

const readState = (req: VercelRequest) => {
  let raw: string | undefined;
  try {
    raw = decodeURIComponent(readRequestCookie(req, STATE_COOKIE) ?? '');
  } catch {
    raw = undefined;
  }
  const [state, nonce, intent] = (raw ?? '').split('.');
  return { state, nonce, intent: (intent === 'link' ? 'link' : 'login') as GoogleIntent };
};

/**
 * GET /api/auth/google/callback verifies the state, exchanges the code and signs the user in.
 * The session is the httpOnly cookie set here; nothing secret is placed in a URL.
 */
export default handle(['GET'], async (req, res) => {
  const { state: expected, nonce, intent } = readState(req);
  const cleared = [stateCookie('', 0)];
  const fail = (code: string) => failRedirect(res, intent, code, cleared);

  try {
    rateLimit(`google:callback:${clientIp(req)}`, 60, 15 * MINUTE);
    const error = first(req.query.error);
    if (error) return fail(error === 'access_denied' ? 'google_cancelled' : 'google_failed');

    const state = first(req.query.state);
    const code = first(req.query.code);
    if (!state || !expected || !nonce || !safeEqual(state, expected)) return fail('google_state_mismatch');
    if (!code) return fail('google_failed');

    const identity = await exchangeGoogleCode(code, nonce);

    if (intent === 'link') {
      await linkGoogleUser(requireAuth(req), identity);
      return redirect(res, `${appUrl()}/auth/google/complete?intent=link`, cleared);
    }

    const user = await resolveGoogleUser(identity);
    startSession(req, res, user, cleared);
    return redirect(res, `${appUrl()}/auth/google/complete`);
  } catch (error) {
    if (!(error instanceof HttpError)) console.error(error);
    return fail(error instanceof HttpError ? (error.code ?? 'google_failed') : 'google_failed');
  }
});
