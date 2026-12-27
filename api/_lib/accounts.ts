import { prisma } from './prisma.js';
import { HttpError } from './http.js';
import type { GoogleIdentity } from './google.js';

/** The account a verified Google identity signs in to, creating it on first use. */
export const resolveGoogleUser = async ({ sub, email, name }: GoogleIdentity) => {
  const linked = await prisma.user.findUnique({ where: { googleId: sub } });
  if (linked) return linked;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (!existing) return prisma.user.create({ data: { email, name, googleId: sub, password: null } });

  if (existing.googleId) {
    throw new HttpError(409, 'This email is already linked to a different Google account.', 'google_account_conflict');
  }
  // Registration does not verify email ownership, so whoever set this password may not own the address.
  // Linking here would hand them the real owner's notes.
  if (existing.password) {
    throw new HttpError(
      409,
      'An account with this email already exists. Sign in with your password, then connect Google in Settings.',
      'google_link_required',
    );
  }
  return prisma.user.update({ where: { id: existing.id }, data: { googleId: sub } });
};

/** Connects Google to the account that is already signed in. */
export const linkGoogleUser = async (userId: string, { sub }: GoogleIdentity) => {
  const owner = await prisma.user.findUnique({ where: { googleId: sub } });
  if (owner) {
    if (owner.id === userId) return owner;
    throw new HttpError(409, 'That Google account is already connected to another account.', 'google_in_use');
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new HttpError(401, 'Please sign in to continue.', 'unauthenticated');
  if (user.googleId) {
    throw new HttpError(409, 'A different Google account is already connected.', 'google_account_conflict');
  }
  return prisma.user.update({ where: { id: userId }, data: { googleId: sub } });
};
