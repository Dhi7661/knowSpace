import { NextFunction, Request, Response } from 'express';
import { Workspace } from '@prisma/client';
import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';

declare global {
  namespace Express {
    interface Request {
      workspace?: Workspace;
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
