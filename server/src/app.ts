import express, { NextFunction, Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { ChatModelClient } from './ai/chat';
import { EmbeddingClient } from './ai/embeddings';
import { AppError } from './lib/errors';
import { LocalStorageAdapter, StorageAdapter } from './lib/storage';
import { requireCsrfHeader } from './middleware/csrf';
import { createRequestLogger } from './middleware/requestLogger';
import { createAuthRouter } from './modules/auth/routes';
import {
  createChatsRouter,
  createMessagesRouter,
  createWorkspaceChatsRouter,
} from './modules/chat/routes';
import {
  createDocumentsRouter,
  createWorkspaceDocumentsRouter,
} from './modules/documents/routes';
import { IngestionQueue } from './modules/ingestion/queue';
import { createP2pRouter } from './modules/p2p/routes';
import {
  createDocumentToolsRouter,
  createQuizzesRouter,
} from './modules/tools/routes';
import { createUsageRouter } from './modules/usage/routes';
import { createWorkspacesRouter } from './modules/workspaces/routes';

export interface AppOptions {
  clientOrigin: string;
  jwtSecret?: string;
  jwtExpiresIn?: string;
  maxUploadMb?: number;
  storage?: StorageAdapter;
  ingestionQueue?: IngestionQueue;
  embeddings?: EmbeddingClient;
  chatClient?: ChatModelClient;
  retrievalTopK?: number;
  retrievalMinScore?: number;
  chatRateLimitPerMin?: number;
  isProduction?: boolean;
  isTest?: boolean;
}

const unconfiguredEmbeddings: EmbeddingClient = {
  async embed() {
    throw new AppError(503, 'AI_UNAVAILABLE', 'Embedding service is not configured.');
  },
};

const unconfiguredChatClient: ChatModelClient = {
  modelName: 'unconfigured',
  async generateText() {
    throw new AppError(503, 'AI_UNAVAILABLE', 'AI service is not configured.');
  },
  async *streamAnswer() {
    throw new AppError(503, 'AI_UNAVAILABLE', 'Chat service is not configured.');
  },
};

interface HttpError extends Error {
  status?: number;
  code?: string;
}

export function createApp({
  clientOrigin,
  jwtSecret = 'test-only-secret-at-least-32-characters-long',
  jwtExpiresIn = '7d',
  maxUploadMb = 10,
  storage = new LocalStorageAdapter('./storage/uploads'),
  ingestionQueue,
  embeddings = unconfiguredEmbeddings,
  chatClient = unconfiguredChatClient,
  retrievalTopK = 6,
  retrievalMinScore,
  chatRateLimitPerMin = 10,
  isProduction = false,
  isTest = false,
}: AppOptions) {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(createRequestLogger({ isTest }));
  const allowedOrigins = clientOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin(requestOrigin, callback) {
        if (!requestOrigin) {
          return callback(null, false);
        }
        return callback(null, allowedOrigins.includes(requestOrigin));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use('/api', requireCsrfHeader);
  app.use(
    '/api/auth',
    createAuthRouter({
      jwtSecret,
      jwtExpiresIn,
      isProduction,
      isTest,
      storage,
    })
  );
  app.use('/api/workspaces', createWorkspacesRouter(jwtSecret, storage));
  app.use(
    '/api/workspaces',
    createWorkspaceDocumentsRouter({
      jwtSecret,
      maxUploadMb,
      storage,
      queue: ingestionQueue,
    })
  );
  app.use(
    '/api/documents',
    createDocumentsRouter({
      jwtSecret,
      storage,
      queue: ingestionQueue,
      embeddings,
      findRateLimitPerMin: Math.max(chatRateLimitPerMin * 2, 20),
      isTest,
    })
  );
  app.use(
    '/api/documents',
    createDocumentToolsRouter({
      jwtSecret,
      textClient: chatClient,
      toolsRateLimitPerMin: chatRateLimitPerMin,
      isTest,
    })
  );
  app.use('/api/quizzes', createQuizzesRouter(jwtSecret));
  app.use('/api/workspaces', createWorkspaceChatsRouter(jwtSecret));
  app.use(
    '/api/chats',
    createChatsRouter({
      jwtSecret,
      embeddings,
      chatClient,
      retrievalTopK,
      retrievalMinScore,
      chatRateLimitPerMin,
      isTest,
    })
  );
  app.use('/api/messages', createMessagesRouter(jwtSecret));
  app.use('/api/usage', createUsageRouter(jwtSecret));
  app.use('/api/p2p', createP2pRouter({ isTest }));

  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
      },
    });
  });

  app.use((err: HttpError, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      return res.status(err.status).json({
        error: {
          code: err.code,
          message: err.message,
        },
      });
    }

    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    const code = err.code ?? (status === 400 ? 'BAD_REQUEST' : 'INTERNAL_ERROR');

    if (status >= 500 && !isTest) {
      console.error('[API Error]', {
        method: req.method,
        path: req.path,
        status,
        code,
        name: err.name,
        message: err.message,
      });
    }

    const message =
      isProduction && status === 500
        ? 'Internal server error'
        : err.message || 'Internal server error';

    return res.status(status).json({
      error: {
        code,
        message,
      },
    });
  });

  return app;
}
