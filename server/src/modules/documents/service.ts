import { DocumentStatus } from '@prisma/client';
import { AppError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { StorageAdapter } from '../../lib/storage';
import { IngestionQueue } from '../ingestion/queue';
import { validateUploadFile } from './validator';

export interface DocumentDto {
  id: string;
  workspaceId: string;
  workspaceName?: string;
  originalFileName: string;
  mimeType: string;
  fileSize: number;
  sha256: string;
  pageCount: number | null;
  status: DocumentStatus;
  processingError: string | null;
  summary: string | null;
  summaryUpdatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const DOCUMENT_SELECT = {
  id: true,
  workspaceId: true,
  originalFileName: true,
  mimeType: true,
  fileSize: true,
  sha256: true,
  pageCount: true,
  status: true,
  processingError: true,
  summary: true,
  summaryUpdatedAt: true,
  createdAt: true,
  updatedAt: true,
  workspace: {
    select: {
      name: true,
    },
  },
} as const;

function toDocumentDto(row: {
  id: string;
  workspaceId: string;
  originalFileName: string;
  mimeType: string;
  fileSize: number;
  sha256: string;
  pageCount: number | null;
  status: DocumentStatus;
  processingError: string | null;
  summary: string | null;
  summaryUpdatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  workspace?: { name: string };
}): DocumentDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    ...(row.workspace ? { workspaceName: row.workspace.name } : {}),
    originalFileName: row.originalFileName,
    mimeType: row.mimeType,
    fileSize: row.fileSize,
    sha256: row.sha256,
    pageCount: row.pageCount,
    status: row.status,
    processingError: row.processingError,
    summary: row.summary,
    summaryUpdatedAt: row.summaryUpdatedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listAllUserDocuments(userId: string): Promise<DocumentDto[]> {
  const rows = await prisma.document.findMany({
    where: {
      workspace: { userId },
    },
    orderBy: { createdAt: 'desc' },
    select: DOCUMENT_SELECT,
  });
  return rows.map(toDocumentDto);
}

export async function listWorkspaceDocuments(
  userId: string,
  workspaceId: string
): Promise<DocumentDto[]> {
  const rows = await prisma.document.findMany({
    where: {
      workspaceId,
      workspace: { userId },
    },
    orderBy: { createdAt: 'desc' },
    select: DOCUMENT_SELECT,
  });
  return rows.map(toDocumentDto);
}

export async function getDocumentById(
  userId: string,
  documentId: string
): Promise<DocumentDto> {
  const row = await prisma.document.findFirst({
    where: {
      id: documentId,
      workspace: { userId },
    },
    select: DOCUMENT_SELECT,
  });

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found.');
  }

  return toDocumentDto(row);
}

export async function uploadWorkspaceDocument(params: {
  userId: string;
  workspaceId: string;
  file: { originalname: string; mimetype: string; buffer: Buffer };
  maxUploadMb: number;
  storage: StorageAdapter;
  queue?: IngestionQueue;
}): Promise<DocumentDto> {
  const { userId, workspaceId, file, maxUploadMb, storage, queue } = params;

  const validated = validateUploadFile(file, maxUploadMb);

  const existing = await prisma.document.findFirst({
    where: {
      workspaceId,
      workspace: { userId },
      sha256: validated.sha256,
    },
    select: { id: true },
  });

  if (existing) {
    throw new AppError(
      409,
      'CONFLICT',
      `Duplicate file. Already exists in this workspace (${existing.id}).`
    );
  }

  const storageKey = await storage.save(file.buffer, file.originalname);

  try {
    const created = await prisma.document.create({
      data: {
        workspaceId,
        originalFileName: file.originalname,
        storageKey,
        mimeType: validated.mimeType,
        fileSize: validated.fileSize,
        sha256: validated.sha256,
        status: 'QUEUED',
      },
      select: DOCUMENT_SELECT,
    });
    queue?.enqueue(created.id);
    return toDocumentDto(created);
  } catch (err) {
    await storage.delete(storageKey).catch(() => undefined);
    throw err;
  }
}

export async function deleteDocumentById(
  userId: string,
  documentId: string,
  storage: StorageAdapter
): Promise<void> {
  const doc = await prisma.document.findFirst({
    where: {
      id: documentId,
      workspace: { userId },
    },
    select: { id: true, storageKey: true },
  });

  if (!doc) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found.');
  }

  const deleted = await prisma.document.deleteMany({
    where: {
      id: doc.id,
      workspace: { userId },
    },
  });

  if (deleted.count === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found.');
  }

  await storage.delete(doc.storageKey);
}

export async function reprocessDocumentById(
  userId: string,
  documentId: string,
  queue?: IngestionQueue
): Promise<DocumentDto> {
  const existing = await prisma.document.findFirst({
    where: {
      id: documentId,
      workspace: { userId },
    },
    select: {
      id: true,
      status: true,
    },
  });

  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found.');
  }

  if (existing.status !== 'FAILED' && existing.status !== 'READY') {
    throw new AppError(
      409,
      'CONFLICT',
      'Document is currently queued or processing.'
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.documentChunk.deleteMany({
      where: { documentId: existing.id },
    });

    return tx.document.update({
      where: { id: existing.id },
      data: {
        status: 'QUEUED',
        processingError: null,
        pageCount: null,
      },
      select: DOCUMENT_SELECT,
    });
  });

  queue?.enqueue(updated.id);
  return toDocumentDto(updated);
}

export async function listDocumentChunks(userId: string, documentId: string) {
  return prisma.documentChunk.findMany({
    where: {
      documentId,
      document: {
        workspace: { userId },
      },
    },
    orderBy: { chunkIndex: 'asc' },
    select: {
      id: true,
      documentId: true,
      chunkIndex: true,
      pageNumber: true,
      locator: true,
      content: true,
      tokenCount: true,
    },
  });
}

export async function getDocumentChunkById(
  userId: string,
  documentId: string,
  chunkId: string
) {
  const chunk = await prisma.documentChunk.findFirst({
    where: {
      id: chunkId,
      documentId,
      document: {
        workspace: { userId },
      },
    },
    select: {
      id: true,
      documentId: true,
      chunkIndex: true,
      pageNumber: true,
      locator: true,
      content: true,
      tokenCount: true,
    },
  });

  if (!chunk) {
    throw new AppError(404, 'NOT_FOUND', 'Chunk not found.');
  }

  return chunk;
}
