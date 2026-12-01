import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';

export interface AppOptions {
  clientOrigin: string;
  isProduction?: boolean;
}

interface HttpError extends Error {
  status?: number;
  code?: string;
}

export function createApp({ clientOrigin, isProduction = false }: AppOptions) {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: clientOrigin,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
      },
    });
  });

  app.use((err: HttpError, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    const code = err.code ?? (status === 400 ? 'BAD_REQUEST' : 'INTERNAL_ERROR');
    const message =
      isProduction && status === 500
        ? 'Internal server error'
        : err.message || 'Internal server error';

    res.status(status).json({
      error: {
        code,
        message,
      },
    });
  });

  return app;
}

