import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { Prisma } from '@prisma/client';
import { EmbeddingClient } from '../../ai/embeddings';
import { prisma } from '../../lib/prisma';
import { StorageAdapter } from '../../lib/storage';
import { buildDocumentChunks } from './chunker';
import { extractByMimeType, IngestionError } from './extractors';

const CHUNK_INSERT_BATCH_SIZE = 50;

type IngestionStage = 'CLAIM' | 'DOWNLOAD' | 'EXTRACT' | 'CHUNK' | 'EMBED' | 'DB_WRITE';

export function toVectorLiteral(vector: number[]): string {
  return `[${vector.join(',')}]`;
}

async function readStreamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function sanitizeLogMessage(err: unknown, stage: IngestionStage): string {
  const raw = err instanceof Error ? err.message : String(err);
  const redacted = raw
    .replace(/([?&]key=)[^&\s"']+/gi, '$1[REDACTED]')
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1[REDACTED]');

  if (stage === 'DB_WRITE') {
    // Avoid logging parameter payloads that may include chunk content.
    return redacted.split('\n')[0].slice(0, 300);
  }
  return redacted.slice(0, 500);
}

export function toSafeErrorMessage(err: unknown): string {
  if (err instanceof IngestionError) {
    return err.message;
  }
  if (err && typeof err === 'object') {
    const record = err as { status?: unknown; code?: unknown; message?: unknown };
    const status = typeof record.status === 'number' ? record.status : undefined;
    const code = typeof record.code === 'string' ? record.code.toLowerCase() : '';
    const lower = typeof record.message === 'string' ? record.message.toLowerCase() : '';

    if (
      status === 429 ||
      lower.includes('429') ||
      lower.includes('quota') ||
      lower.includes('resource_exhausted')
    ) {
      return 'Embedding service is temporarily busy. Click Reprocess to try again.';
    }
    if (
      status === 401 ||
      status === 403 ||
      status === 404 ||
      lower.includes('api_key') ||
      lower.includes('api key') ||
      lower.includes('permission_denied') ||
      lower.includes('unauthenticated') ||
      (lower.includes('not_found') && lower.includes('model'))
    ) {
      return 'AI embedding configuration error. Please check server configuration.';
    }
    if (code === 'p2028' || lower.includes('transaction already closed')) {
      return 'Timed out while saving indexed chunks. Click Reprocess to try again.';
    }
  }
  return 'Failed to process document. Click Reprocess to try again.';
}

export async function processDocument(
  documentId: string,
  deps: {
    storage: StorageAdapter;
    embeddings: EmbeddingClient;
  }
): Promise<void> {
  const claimed = await prisma.document.updateMany({
    where: {
      id: documentId,
      status: 'QUEUED',
    },
    data: {
      status: 'EXTRACTING',
      processingError: null,
    },
  });

  if (claimed.count === 0) {
    return;
  }

  let stage: IngestionStage = 'CLAIM';

  try {
    const doc = await prisma.document.findUnique({
      where: { id: documentId },
      select: {
        id: true,
        storageKey: true,
        mimeType: true,
        originalFileName: true,
      },
    });

    if (!doc) {
      return;
    }

    stage = 'DOWNLOAD';
    const stream = await deps.storage.read(doc.storageKey);
    const buffer = await readStreamToBuffer(stream);

    stage = 'EXTRACT';
    const extraction = await extractByMimeType(buffer, doc.mimeType, doc.originalFileName);

    stage = 'CHUNK';
    const chunks = buildDocumentChunks(extraction);

    const stillExtracting = await prisma.document.updateMany({
      where: { id: documentId, status: 'EXTRACTING' },
      data: {
        status: 'EMBEDDING',
        ...(extraction.pageCount !== null ? { pageCount: extraction.pageCount } : {}),
      },
    });
    if (stillExtracting.count === 0) {
      return;
    }

    stage = 'EMBED';
    const vectors = await deps.embeddings.embed(
      chunks.map((c) => c.content),
      'RETRIEVAL_DOCUMENT'
    );

    stage = 'DB_WRITE';
    await prisma.$transaction(
      async (tx) => {
        const exists = await tx.document.findUnique({
          where: { id: documentId },
          select: { id: true },
        });
        if (!exists) {
          return;
        }

        await tx.documentChunk.deleteMany({
          where: { documentId },
        });

        for (let i = 0; i < chunks.length; i += CHUNK_INSERT_BATCH_SIZE) {
          const batch = chunks.slice(i, i + CHUNK_INSERT_BATCH_SIZE);
          const rows = batch.map((chunk, offset) => {
            const vec = toVectorLiteral(vectors[i + offset]);
            return Prisma.sql`(
              ${crypto.randomUUID()},
              ${documentId},
              ${chunk.chunkIndex},
              ${chunk.pageNumber},
              ${chunk.locator},
              ${chunk.content},
              ${chunk.tokenCount},
              ${vec}::vector
            )`;
          });

          await tx.$executeRaw(
            Prisma.sql`
              INSERT INTO "DocumentChunk"
                (id, "documentId", "chunkIndex", "pageNumber", locator, content, "tokenCount", embedding)
              VALUES ${Prisma.join(rows)}
            `
          );
        }

        await tx.document.update({
          where: { id: documentId },
          data: {
            status: 'READY',
            pageCount: extraction.pageCount,
            processingError: null,
          },
        });
      },
      { timeout: 30000, maxWait: 10000 }
    );
  } catch (err) {
    const errRecord =
      err && typeof err === 'object'
        ? (err as { name?: unknown; status?: unknown; code?: unknown })
        : {};
    console.error('[Ingestion Error]', {
      documentId,
      stage,
      name: typeof errRecord.name === 'string' ? errRecord.name : undefined,
      status: errRecord.status,
      code: errRecord.code,
      message: sanitizeLogMessage(err, stage),
    });

    await prisma.documentChunk
      .deleteMany({ where: { documentId } })
      .catch(() => undefined);

    await prisma.document
      .updateMany({
        where: { id: documentId },
        data: {
          status: 'FAILED',
          processingError: toSafeErrorMessage(err),
        },
      })
      .catch(() => undefined);
  }
}

