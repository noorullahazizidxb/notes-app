import { z } from 'zod';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { HttpError, handle, readJsonBody } from '../../_lib/http.js';
import { requireAuth, startSession } from '../../_lib/auth.js';
import {
  authorizeUrl,
  failRedirect,
  randomToken,
  redirect,
  stateCookie,
  verifyGoogleIdToken,
  type GoogleIntent,
} from '../../_lib/google.js';
import { resolveGoogleUser } from '../../_lib/accounts.js';
import { MINUTE, clientIp, rateLimit } from '../../_lib/rateLimit.js';

const googleSchema = z.object({
  idToken: z.string({ error: 'Missing Google ID token.' }).min(1, 'Missing Google ID token.').max(4096),
});

const intentOf = (req: VercelRequest): GoogleIntent => {
  const raw = Array.isArray(req.query.intent) ? req.query.intent[0] : req.query.intent;
  return raw === 'link' ? 'link' : 'login';
};

/** GET: sends the browser to Google (the web app's flow). */
const start = (req: VercelRequest, res: VercelResponse): void => {
  const intent = intentOf(req);
  rateLimit(`google:start:${clientIp(req)}`, 60, 15 * MINUTE);
  try {
    // Connecting Google only makes sense for someone who is signed in.
    if (intent === 'link') requireAuth(req);
    const state = randomToken();
    const nonce = randomToken();
    redirect(res, authorizeUrl(state, nonce), [stateCookie(`${state}.${nonce}.${intent}`, 600)]);
  } catch (error) {
    failRedirect(res, intent, error instanceof HttpError ? (error.code ?? 'google_failed') : 'google_failed');
  }
};

/**
 * GET /api/auth/google starts the redirect flow; the callback finishes it.
 * POST /api/auth/google { idToken } is for clients that already hold an ID token and answers like a password login.
 */
export default handle(['GET', 'POST'], async (req, res) => {
  if (req.method === 'GET') return start(req, res);

  const { idToken } = googleSchema.parse(readJsonBody(req));
  rateLimit(`google:ip:${clientIp(req)}`, 30, 15 * MINUTE);

  const user = await resolveGoogleUser(await verifyGoogleIdToken(idToken));
  res.status(200).json(startSession(req, res, user));
});
