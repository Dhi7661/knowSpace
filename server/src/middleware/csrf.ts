import { NextFunction, Request, Response } from 'express';
import { AppError } from '../lib/errors';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function requireCsrfHeader(req: Request, _res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }
  const header = req.get('X-Requested-With');
  if (header !== 'KnowSpace') {
    return next(
      new AppError(403, 'FORBIDDEN', 'Missing or invalid X-Requested-With header.')
    );
  }
  return next();
}

