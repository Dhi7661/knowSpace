import { CookieOptions, Router } from 'express';
import rateLimit from 'express-rate-limit';
import { assertNotDemoAccountDelete } from '../../lib/demo';
import { StorageAdapter } from '../../lib/storage';
import { AUTH_COOKIE_NAME, createAuthMiddleware } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { loginSchema, registerSchema } from './schema';
import { deleteUser, loginUser, registerUser, signAuthToken } from './service';

export interface AuthRouterOptions {
  jwtSecret: string;
  jwtExpiresIn: string;
  isProduction: boolean;
  isTest?: boolean;
  storage?: StorageAdapter;
}

export function createAuthRouter({
  jwtSecret,
  jwtExpiresIn,
  isProduction,
  isTest = false,
  storage,
}: AuthRouterOptions) {
  const router = Router();
  const requireAuth = createAuthMiddleware(jwtSecret);

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => isTest,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many authentication attempts. Please try again later.',
      },
    },
  });

  const cookieOptions: CookieOptions = {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };

  router.post('/register', authLimiter, validateBody(registerSchema), async (req, res, next) => {
    try {
      const user = await registerUser(req.body);
      const token = signAuthToken(user.id, jwtSecret, jwtExpiresIn);
      res.cookie(AUTH_COOKIE_NAME, token, cookieOptions);
      res.status(201).json({ user });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', authLimiter, validateBody(loginSchema), async (req, res, next) => {
    try {
      const user = await loginUser(req.body);
      const token = signAuthToken(user.id, jwtSecret, jwtExpiresIn);
      res.cookie(AUTH_COOKIE_NAME, token, cookieOptions);
      res.status(200).json({ user });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', (_req, res) => {
    res.clearCookie(AUTH_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProduction,
      path: '/',
    });
    res.status(204).send();
  });

  router.get('/me', requireAuth, (req, res) => {
    res.status(200).json({ user: req.user });
  });

  router.delete('/me', requireAuth, async (req, res, next) => {
    try {
      assertNotDemoAccountDelete(req.user!.email);
      await deleteUser(req.user!.id, storage);
      res.clearCookie(AUTH_COOKIE_NAME, {
        httpOnly: true,
        sameSite: 'lax',
        secure: isProduction,
        path: '/',
      });
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  return router;
}

