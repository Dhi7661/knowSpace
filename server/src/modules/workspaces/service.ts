import { AppError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { StorageAdapter } from '../../lib/storage';
import { CreateWorkspaceInput, UpdateWorkspaceInput } from './schema';

export interface WorkspaceDto {
  id: string;
  name: string;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
  documentCount: number;
  chatCount: number;
}

function toWorkspaceDto(row: {
  id: string;
  name: string;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
  _count: { documents: number; chats: number };
}): WorkspaceDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    documentCount: row._count.documents,
    chatCount: row._count.chats,
  };
}

export async function listWorkspaces(userId: string): Promise<WorkspaceDto[]> {
  const rows = await prisma.workspace.findMany({
    where: { userId },
    orderBy: { updatedAt: 'desc' },
    include: {
      _count: {
        select: { documents: true, chats: true },
      },
    },
  });
  return rows.map(toWorkspaceDto);
}

export async function getWorkspace(userId: string, workspaceId: string): Promise<WorkspaceDto> {
  const row = await prisma.workspace.findFirst({
    where: { id: workspaceId, userId },
    include: {
      _count: {
        select: { documents: true, chats: true },
      },
    },
  });
  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Workspace not found.');
  }
  return toWorkspaceDto(row);
}

export async function createWorkspace(
  userId: string,
  input: CreateWorkspaceInput
): Promise<WorkspaceDto> {
  const row = await prisma.workspace.create({
    data: {
      userId,
      name: input.name,
      description: input.description || null,
    },
    include: {
      _count: {
        select: { documents: true, chats: true },
      },
    },
  });
  return toWorkspaceDto(row);
}

export async function updateWorkspace(
  userId: string,
  workspaceId: string,
  input: UpdateWorkspaceInput
): Promise<WorkspaceDto> {
  const result = await prisma.workspace.updateMany({
    where: { id: workspaceId, userId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description || null } : {}),
    },
  });

  if (result.count === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Workspace not found.');
  }

  return getWorkspace(userId, workspaceId);
}

export async function deleteWorkspace(
  userId: string,
  workspaceId: string,
  storage?: StorageAdapter
): Promise<void> {
  const docs = storage
    ? await prisma.document.findMany({
        where: { workspaceId, workspace: { userId } },
        select: { storageKey: true },
      })
    : [];

  const result = await prisma.workspace.deleteMany({
    where: { id: workspaceId, userId },
  });

  if (result.count === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Workspace not found.');
  }

  if (storage && docs.length > 0) {
    await Promise.all(docs.map((d) => storage.delete(d.storageKey).catch(() => undefined)));
  }
}

