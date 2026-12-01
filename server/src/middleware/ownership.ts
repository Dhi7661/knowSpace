import { NextFunction, Request, Response } from 'express';
import { Document, Workspace } from '@prisma/client';
import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';

declare global {
  namespace Express {
    interface Request {
      workspace?: Workspace;
      document?: Document;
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
