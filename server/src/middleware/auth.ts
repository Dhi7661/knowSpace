import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';

export const AUTH_COOKIE_NAME = 'knowspace_token';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function createAuthMiddleware(jwtSecret: string) {
  return async function requireAuth(req: Request, _res: Response, next: NextFunction) {
    const token = req.cookies?.[AUTH_COOKIE_NAME];
    if (!token || typeof token !== 'string') {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required.'));
    }

    let sub: string | undefined;
    try {
      const payload = jwt.verify(token, jwtSecret) as jwt.JwtPayload;
      if (typeof payload.sub === 'string') {
        sub = payload.sub;
      }
    } catch {
      return next(new AppError(401, 'UNAUTHORIZED', 'Invalid or expired session.'));
    }

    if (!sub) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Invalid or expired session.'));
    }

    try {
      const user = await prisma.user.findUnique({
        where: { id: sub },
        select: { id: true, name: true, email: true, createdAt: true },
      });
      if (!user) {
        return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required.'));
      }
      req.user = user;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

