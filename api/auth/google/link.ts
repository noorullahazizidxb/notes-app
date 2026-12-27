import { z } from 'zod';
import { handle, readJsonBody } from '../../_lib/http.js';
import { requireAuth, toPublicUser } from '../../_lib/auth.js';
import { verifyGoogleIdToken } from '../../_lib/google.js';
import { linkGoogleUser } from '../../_lib/accounts.js';
import { MINUTE, clientIp, rateLimit } from '../../_lib/rateLimit.js';

const linkSchema = z.object({
  idToken: z.string({ error: 'Missing Google ID token.' }).min(1, 'Missing Google ID token.').max(4096),
});

/** POST /api/auth/google/link { idToken } — connects Google to the signed-in account. */
export default handle(['POST'], async (req, res) => {
  const userId = requireAuth(req);
  const { idToken } = linkSchema.parse(readJsonBody(req));
  rateLimit(`google:ip:${clientIp(req)}`, 30, 15 * MINUTE);

  const user = await linkGoogleUser(userId, await verifyGoogleIdToken(idToken));
  res.status(200).json({ user: toPublicUser(user) });
});
