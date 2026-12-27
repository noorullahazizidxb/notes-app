import { z } from 'zod';
import { prisma } from '../_lib/prisma.js';
import { HttpError, handle, readJsonBody } from '../_lib/http.js';
import { hashPassword, startSession } from '../_lib/auth.js';
import { MINUTE, clientIp, rateLimit } from '../_lib/rateLimit.js';
import { forwardedClientIp, verifyRecaptcha } from '../_lib/recaptcha.js';

const registerSchema = z.object({
  email: z.string({ error: 'Email is required.' }).trim().toLowerCase().max(254).email('Invalid email address.'),
  password: z
    .string({ error: 'Password is required.' })
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password must be at most 128 characters.'),
  name: z.string().trim().min(1).max(64, 'Name must be at most 64 characters.').optional(),
  recaptchaToken: z.string().max(4096).optional(),
});

export default handle(['POST'], async (req, res) => {
  const { email, password, name, recaptchaToken } = registerSchema.parse(readJsonBody(req));

  rateLimit(`register:ip:${clientIp(req)}`, 10, 60 * MINUTE);
  await verifyRecaptcha(recaptchaToken, 'register', forwardedClientIp(req.headers['x-forwarded-for']));

  if (await prisma.user.findUnique({ where: { email } })) {
    throw new HttpError(409, 'An account with that email already exists.', 'email_taken');
  }

  const user = await prisma.user.create({
    data: { email, password: await hashPassword(password), name: name ?? null },
  });
  res.status(201).json(startSession(req, res, user));
});
