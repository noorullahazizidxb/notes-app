import { prisma } from '../_lib/prisma.js';
import { HttpError, handle } from '../_lib/http.js';
import { endSession, requireAuth, startSession } from '../_lib/auth.js';

/** Current user. Also (re)issues the cookie, which moves clients off a stored bearer token. */
export default handle(['GET'], async (req, res) => {
  const userId = requireAuth(req);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    endSession(req, res);
    throw new HttpError(401, 'Please sign in to continue.', 'unauthenticated');
  }

  res.status(200).json({ user: startSession(req, res, user).user });
});
