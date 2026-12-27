import { z } from 'zod';
import { prisma } from '../_lib/prisma.js';
import { HttpError, handle, readJsonBody } from '../_lib/http.js';
import { startSession, verifyPassword } from '../_lib/auth.js';
import { MINUTE, clientIp, rateLimit } from '../_lib/rateLimit.js';
import { forwardedClientIp, verifyRecaptcha } from '../_lib/recaptcha.js';

const loginSchema = z.object({
  email: z.string({ error: 'Email is required.' }).trim().toLowerCase().max(254).email('Invalid email address.'),
  password: z.string({ error: 'Password is required.' }).min(1, 'Password is required.').max(128),
  recaptchaToken: z.string().max(4096).optional(),
});

export default handle(['POST'], async (req, res) => {
  const { email, password, recaptchaToken } = loginSchema.parse(readJsonBody(req));

  const ip = clientIp(req);
  rateLimit(`login:ip:${ip}`, 50, 15 * MINUTE);
  rateLimit(`login:burst:${ip}:${email}`, 5, MINUTE);
  rateLimit(`login:pair:${ip}:${email}`, 20, 15 * MINUTE);
  rateLimit(`login:email:${email}`, 50, 60 * MINUTE);
  await verifyRecaptcha(recaptchaToken, 'login', forwardedClientIp(req.headers['x-forwarded-for']));

  const user = await prisma.user.findUnique({ where: { email } });
  const valid = await verifyPassword(password, user?.password);
  if (!user || !valid) throw new HttpError(401, 'Invalid email or password.', 'invalid_credentials');

  res.status(200).json(startSession(req, res, user));
});
