import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { ChatModelClient } from '../../ai/chat';
import { EmbeddingClient } from '../../ai/embeddings';
import { createAuthMiddleware } from '../../middleware/auth';
import {
  requireChatOwner,
  requireMessageOwner,
  requireWorkspaceOwner,
} from '../../middleware/ownership';
import { validateBody, validateParams } from '../../middleware/validate';
import {
  createChatSchema,
  feedbackSchema,
  idParamSchema,
  renameChatSchema,
  sendMessageSchema,
} from './schema';
import {
  createWorkspaceChat,
  deleteChatById,
  handleChatQuestionStream,
  listChatMessages,
  listWorkspaceChats,
  renameChatById,
  setMessageFeedback,
} from './service';

export function createWorkspaceChatsRouter(jwtSecret: string) {
  const router = Router();
  const requireAuth = createAuthMiddleware(jwtSecret);

  router.use(requireAuth);

  router.get(
    '/:id/chats',
    validateParams(idParamSchema),
    requireWorkspaceOwner,
    async (req, res, next) => {
      try {
        const chats = await listWorkspaceChats(req.workspace!.id);
        res.status(200).json({ chats });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/chats',
    validateParams(idParamSchema),
    requireWorkspaceOwner,
    validateBody(createChatSchema),
    async (req, res, next) => {
      try {
        const chat = await createWorkspaceChat(req.workspace!.id, req.body.title);
        res.status(201).json({ chat });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

export interface ChatsRouterOptions {
  jwtSecret: string;
  embeddings: EmbeddingClient;
  chatClient: ChatModelClient;
  retrievalTopK?: number;
  retrievalMinScore?: number;
  chatRateLimitPerMin?: number;
  isTest?: boolean;
}

export function createChatsRouter({
  jwtSecret,
  embeddings,
  chatClient,
  retrievalTopK = 6,
  retrievalMinScore,
  chatRateLimitPerMin = 10,
  isTest = false,
}: ChatsRouterOptions) {
  const router = Router();
  const requireAuth = createAuthMiddleware(jwtSecret);

  const chatLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: chatRateLimitPerMin,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => isTest,
    keyGenerator: (req) => req.user?.id ?? 'anonymous',
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many questions in a short time. Please wait a moment.',
      },
    },
  });

  router.use(requireAuth);

  router.patch(
    '/:id',
    validateParams(idParamSchema),
    requireChatOwner,
    validateBody(renameChatSchema),
    async (req, res, next) => {
      try {
        const chat = await renameChatById(req.chat!.id, req.body.title);
        res.status(200).json({ chat });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/:id',
    validateParams(idParamSchema),
    requireChatOwner,
    async (req, res, next) => {
      try {
        await deleteChatById(req.chat!.id);
        res.status(204).send();
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/:id/messages',
    validateParams(idParamSchema),
    requireChatOwner,
    async (req, res, next) => {
      try {
        const messages = await listChatMessages(req.chat!.id);
        res.status(200).json({ messages });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/messages',
    validateParams(idParamSchema),
    requireChatOwner,
    chatLimiter,
    validateBody(sendMessageSchema),
    async (req, res, next) => {
      try {
        await handleChatQuestionStream({
          res,
          userId: req.user!.id,
          chat: req.chat!,
          content: req.body.content,
          style: req.body.style,
          length: req.body.length,
          regenerate: req.body.regenerate,
          documentIds: req.body.documentIds,
          embeddings,
          chatClient,
          topK: retrievalTopK,
          minScore: retrievalMinScore,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

export function createMessagesRouter(jwtSecret: string) {
  const router = Router();
  const requireAuth = createAuthMiddleware(jwtSecret);

  router.use(requireAuth);

  router.post(
    '/:id/feedback',
    validateParams(idParamSchema),
    requireMessageOwner,
    validateBody(feedbackSchema),
    async (req, res, next) => {
      try {
        const message = await setMessageFeedback(req.message!.id, req.body.value);
        res.status(200).json({ message });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
