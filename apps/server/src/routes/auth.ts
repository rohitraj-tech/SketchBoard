import { Router } from 'express';
import { z } from 'zod';
import { AuthSession, User } from '../models/index.js';
import {
  accessAge,
  accessToken,
  authenticate,
  cookieOptions,
  digest,
  hashPassword,
  refreshAge,
  refreshToken,
  verifyPassword,
} from '../middleware/security.js';
import { rateLimit } from 'express-rate-limit';

const credentials = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(320)
    .transform((s) => s.toLowerCase()),
  password: z.string().min(12).max(128),
});
const registration = credentials
  .extend({ displayName: z.string().trim().min(1).max(100) })
  .strict();
const login = credentials.strict();
const empty = z.object({}).strict();
const router = Router();
// Per-instance memory limiter; production deployments with multiple replicas need a shared limiter upstream.
router.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many authentication requests. Try again later.',
      },
    },
  }),
);
function cookies(res: import('express').Response, userId: string, id: string, token: string) {
  res.cookie('access', accessToken(userId, id), { ...cookieOptions, maxAge: accessAge * 1000 });
  res.cookie('refresh', id + '.' + token, { ...cookieOptions, maxAge: refreshAge * 1000 });
}
async function newSession(res: import('express').Response, id: string) {
  const token = refreshToken(),
    session = await AuthSession.create({
      userId: id,
      tokenHash: digest(token),
      expiresAt: new Date(Date.now() + refreshAge * 1000),
    });
  cookies(res, id, String(session._id), token);
}
// Equal-cost verification limits the account-existence timing signal for unknown or legacy users.
const dummy = hashPassword('not-a-real-account-password');
router.post('/register', async (req, res) => {
  const data = registration.parse(req.body);
  const passwordHash = await hashPassword(data.password);
  try {
    const user = await User.create({
      email: data.email,
      displayName: data.displayName,
      passwordHash,
    });
    await newSession(res, String(user._id));
    res
      .status(201)
      .json({ user: { id: String(user._id), displayName: user.displayName, email: user.email } });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000)
      return res.status(409).json({
        error: {
          code: 'REGISTRATION_FAILED',
          message: 'Unable to register this account.',
          requestId: res.locals.requestId,
        },
      });
    throw error;
  }
});
router.post('/login', async (req, res) => {
  const data = login.parse(req.body),
    user = await User.findOne({ email: data.email }).select('+passwordHash').exec();
  const valid = await verifyPassword(data.password, user?.passwordHash ?? (await dummy));
  if (!user || !user.passwordHash || !valid)
    return res.status(401).json({
      error: {
        code: 'LOGIN_FAILED',
        message: 'Invalid credentials.',
        requestId: res.locals.requestId,
      },
    });
  await newSession(res, String(user._id));
  res.json({ user: { id: String(user._id), displayName: user.displayName, email: user.email } });
});
router.post('/refresh', async (req, res) => {
  empty.parse(req.body);
  const value = req.cookies?.refresh,
    parts = typeof value === 'string' ? value.split('.') : [];
  const [id, token] = parts;
  if (!id || !token || !/^[a-f0-9]{24}$/i.test(id) || !/^[A-Za-z0-9_-]{43}$/.test(token))
    return res.status(401).json({
      error: {
        code: 'UNAUTHENTICATED',
        message: 'Please sign in.',
        requestId: res.locals.requestId,
      },
    });
  const next = refreshToken();
  // Atomic compare-and-swap makes a refresh token single-use even under concurrent requests.
  const session = await AuthSession.findOneAndUpdate(
    { _id: id, tokenHash: digest(token), expiresAt: { $gt: new Date() } },
    { $set: { tokenHash: digest(next) } },
    { returnDocument: 'after' },
  ).exec();
  if (!session)
    return res.status(401).json({
      error: {
        code: 'UNAUTHENTICATED',
        message: 'Please sign in.',
        requestId: res.locals.requestId,
      },
    });
  cookies(res, String(session.userId), id, next);
  res.json({ ok: true });
});
router.post('/logout', async (req, res) => {
  empty.parse(req.body);
  // A refresh cookie is sufficient to revoke its own session even after the access token expired.
  const value = req.cookies?.refresh,
    [id, token] = typeof value === 'string' ? value.split('.') : [];
  if (id && token && /^[a-f0-9]{24}$/i.test(id))
    await AuthSession.deleteOne({ _id: id, tokenHash: digest(token) });
  res.clearCookie('access', cookieOptions);
  res.clearCookie('refresh', cookieOptions);
  res.json({ ok: true });
});
router.get('/me', authenticate, async (_req, res) => {
  const user = await User.findById(res.locals.userId).select('displayName email').lean();
  if (!user)
    return res.status(401).json({
      error: {
        code: 'UNAUTHENTICATED',
        message: 'Please sign in.',
        requestId: res.locals.requestId,
      },
    });
  res.json({ user: { id: String(user._id), displayName: user.displayName, email: user.email } });
});
export default router;
