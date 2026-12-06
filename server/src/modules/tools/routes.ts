import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { TextGenerationClient } from '../../ai/chat';
import { createAuthMiddleware } from '../../middleware/auth';
import { requireDocumentOwner, requireQuizOwner } from '../../middleware/ownership';
import { validateBody, validateParams } from '../../middleware/validate';
import {
  createQuizRequestSchema,
  documentToolParamSchema,
  quizIdParamSchema,
  submitQuizAttemptSchema,
  summaryRequestSchema,
} from './schema';
import {
  generateDocumentQuiz,
  generateDocumentSummary,
  getQuizById,
  submitQuizAttempt,
} from './service';

export function createDocumentToolsRouter(options: {
  jwtSecret: string;
  textClient: TextGenerationClient;
  toolsRateLimitPerMin?: number;
  isTest?: boolean;
}) {
  const router = Router();
  const requireAuth = createAuthMiddleware(options.jwtSecret);

  const toolsLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: options.toolsRateLimitPerMin ?? 10,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => Boolean(options.isTest),
    keyGenerator: (req) => req.user?.id ?? 'anonymous',
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many AI tool requests. Please wait a moment.',
      },
    },
  });

  router.use(requireAuth);
  router.use(toolsLimiter);

  router.post(
    '/:id/summary',
    validateParams(documentToolParamSchema),
    requireDocumentOwner,
    validateBody(summaryRequestSchema),
    async (req, res, next) => {
      try {
        const result = await generateDocumentSummary({
          userId: req.user!.id,
          documentId: req.document!.id,
          refresh: req.body.refresh,
          textClient: options.textClient,
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/quizzes',
    validateParams(documentToolParamSchema),
    requireDocumentOwner,
    validateBody(createQuizRequestSchema),
    async (req, res, next) => {
      try {
        const quiz = await generateDocumentQuiz({
          userId: req.user!.id,
          documentId: req.document!.id,
          count: req.body.count,
          difficulty: req.body.difficulty,
          questionType: req.body.questionType,
          textClient: options.textClient,
        });
        res.status(201).json({ quiz });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

export function createQuizzesRouter(jwtSecret: string) {
  const router = Router();
  const requireAuth = createAuthMiddleware(jwtSecret);

  router.use(requireAuth);

  router.get(
    '/:id',
    validateParams(quizIdParamSchema),
    requireQuizOwner,
    async (req, res, next) => {
      try {
        const quiz = await getQuizById(req.quiz!.id);
        res.status(200).json({ quiz });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/attempts',
    validateParams(quizIdParamSchema),
    requireQuizOwner,
    validateBody(submitQuizAttemptSchema),
    async (req, res, next) => {
      try {
        const result = await submitQuizAttempt({
          quizId: req.quiz!.id,
          answers: req.body.answers,
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

