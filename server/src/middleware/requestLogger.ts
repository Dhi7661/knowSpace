import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';

const SAFE_REQUEST_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function createRequestLogger({ isTest = false }: { isTest?: boolean }) {
  return (req: Request, res: Response, next: NextFunction) => {
    const incomingId = req.get('X-Request-Id');
    const requestId =
      incomingId && SAFE_REQUEST_ID_RE.test(incomingId)
        ? incomingId
        : crypto.randomUUID();

    res.setHeader('X-Request-Id', requestId);
    const startMs = performance.now();

    if (!isTest) {
      res.on('finish', () => {
        const durationMs = Math.round(performance.now() - startMs);
        console.log(
          JSON.stringify({
            type: 'http_request',
            requestId,
            method: req.method,
            path: req.path,
            status: res.statusCode,
            durationMs,
          })
        );
      });
    }

    next();
  };
}

