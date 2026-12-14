import type { RequestHandler } from 'express';
import { randomBytes, createHash, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { AuthSession } from '../models/index.js';
import { environment } from '../config/environment.js';

function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCallback(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
}
const secret = environment.JWT_SECRET;
export const accessAge = 15 * 60,
  refreshAge = 7 * 24 * 60 * 60;
export const cookieOptions = {
  httpOnly: true,
  secure: environment.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/',
};
/** Password hashing is salted and intentionally expensive. No plaintext password is stored or logged. */
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const hash = await derive(password, salt);
  return salt + ':' + hash.toString('hex');
}
export async function verifyPassword(password: string, stored: string) {
  const [salt, encoded] = stored.split(':');
  if (!salt || !encoded || !/^[a-f0-9]{128}$/i.test(encoded)) return false;
  const actual = await derive(password, salt),
    expected = Buffer.from(encoded, 'hex');
  return timingSafeEqual(actual, expected);
}
export const digest = (s: string) => createHash('sha256').update(s).digest('hex');
export const refreshToken = () => randomBytes(32).toString('base64url');
/** Access JWTs are short lived, algorithm restricted, and tied to a server-side revocable session. */
export function accessToken(userId: string, sessionId: string) {
  return jwt.sign({ sid: sessionId }, secret, {
    subject: userId,
    expiresIn: accessAge,
    algorithm: 'HS256',
    issuer: 'sketchboard',
    audience: 'sketchboard-web',
  });
}
export const authenticate: RequestHandler = async (req, res, next) => {
  try {
    const raw = req.cookies?.access;
    if (typeof raw !== 'string')
      return res.status(401).json({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Please sign in.',
          requestId: res.locals.requestId,
        },
      });
    const claims = jwt.verify(raw, secret, {
      algorithms: ['HS256'],
      issuer: 'sketchboard',
      audience: 'sketchboard-web',
    });
    if (
      typeof claims === 'string' ||
      typeof claims.sub !== 'string' ||
      typeof claims.sid !== 'string' ||
      !/^\w{24}$/.test(claims.sid) ||
      !/^[a-f0-9]{24}$/i.test(claims.sub)
    )
      throw Error('Invalid claims');
    const session = await AuthSession.exists({
      _id: claims.sid,
      userId: claims.sub,
      expiresAt: { $gt: new Date() },
    });
    if (!session) throw Error('Session revoked');
    res.locals.userId = claims.sub;
    res.locals.sessionId = claims.sid;
    next();
  } catch (error) {
    if (
      error instanceof jwt.JsonWebTokenError ||
      (error instanceof Error && ['Invalid claims', 'Session revoked'].includes(error.message))
    )
      return res.status(401).json({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Please sign in.',
          requestId: res.locals.requestId,
        },
      });
    next(error);
  }
};
/** State-changing requests must originate from the configured UI, preventing cross-site cookie requests. */
export const csrf: RequestHandler = (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('Origin') !== environment.FRONTEND_ORIGIN)
    return res.status(403).json({
      error: {
        code: 'ORIGIN_DENIED',
        message: 'Request origin is not allowed.',
        requestId: res.locals.requestId,
      },
    });
  if (!req.is('application/json'))
    return res.status(415).json({
      error: {
        code: 'UNSUPPORTED_MEDIA_TYPE',
        message: 'JSON is required.',
        requestId: res.locals.requestId,
      },
    });
  next();
};
