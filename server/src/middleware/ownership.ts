import { NextFunction, Request, Response } from 'express';
import { Chat, Document, Message, Quiz, Workspace } from '@prisma/client';
import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';

declare global {
  namespace Express {
    interface Request {
      workspace?: Workspace;
      document?: Document;
      chat?: Chat;
      message?: Message;
      quiz?: Quiz;
    }
  }
}

export async function requireWorkspaceOwner(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  const userId = req.user?.id;
  const rawId = req.params.id;
  const workspaceId = typeof rawId === 'string' ? rawId : undefined;

  if (!userId) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required.'));
  }

  if (!workspaceId) {
    return next(new AppError(404, 'NOT_FOUND', 'Workspace not found.'));
  }

  try {
    const workspace = await prisma.workspace.findFirst({
      where: {
        id: workspaceId,
        userId,
      },
    });

    if (!workspace) {
      return next(new AppError(404, 'NOT_FOUND', 'Workspace not found.'));
    }

    req.workspace = workspace;
    return next();
  } catch (err) {
    return next(err);
  }
}

export async function requireDocumentOwner(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  const userId = req.user?.id;
  const rawId = req.params.id;
  const documentId = typeof rawId === 'string' ? rawId : undefined;

  if (!userId) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required.'));
  }

  if (!documentId) {
    return next(new AppError(404, 'NOT_FOUND', 'Document not found.'));
  }

  try {
    const document = await prisma.document.findFirst({
      where: {
        id: documentId,
        workspace: { userId },
      },
    });

    if (!document) {
      return next(new AppError(404, 'NOT_FOUND', 'Document not found.'));
    }

    req.document = document;
    return next();
  } catch (err) {
    return next(err);
  }
}

export async function requireChatOwner(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  const userId = req.user?.id;
  const rawId = req.params.id;
  const chatId = typeof rawId === 'string' ? rawId : undefined;

  if (!userId) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required.'));
  }

  if (!chatId) {
    return next(new AppError(404, 'NOT_FOUND', 'Chat not found.'));
  }

  try {
    const chat = await prisma.chat.findFirst({
      where: {
        id: chatId,
        workspace: { userId },
      },
    });

    if (!chat) {
      return next(new AppError(404, 'NOT_FOUND', 'Chat not found.'));
    }

    req.chat = chat;
    return next();
  } catch (err) {
    return next(err);
  }
}

export async function requireMessageOwner(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  const userId = req.user?.id;
  const rawId = req.params.id;
  const messageId = typeof rawId === 'string' ? rawId : undefined;

  if (!userId) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required.'));
  }

  if (!messageId) {
    return next(new AppError(404, 'NOT_FOUND', 'Message not found.'));
  }

  try {
    const message = await prisma.message.findFirst({
      where: {
        id: messageId,
        chat: {
          workspace: { userId },
        },
      },
    });

    if (!message) {
      return next(new AppError(404, 'NOT_FOUND', 'Message not found.'));
    }

    req.message = message;
    return next();
  } catch (err) {
    return next(err);
  }
}

export async function requireQuizOwner(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  const userId = req.user?.id;
  const rawId = req.params.id;
  const quizId = typeof rawId === 'string' ? rawId : undefined;

  if (!userId) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required.'));
  }

  if (!quizId) {
    return next(new AppError(404, 'NOT_FOUND', 'Quiz not found.'));
  }

  try {
    const quiz = await prisma.quiz.findFirst({
      where: {
        id: quizId,
        document: {
          workspace: { userId },
        },
      },
    });

    if (!quiz) {
      return next(new AppError(404, 'NOT_FOUND', 'Quiz not found.'));
    }

    req.quiz = quiz;
    return next();
  } catch (err) {
    return next(err);
  }
}
