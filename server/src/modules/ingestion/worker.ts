import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { EmbeddingClient } from '../../ai/embeddings';
import { prisma } from '../../lib/prisma';
import { StorageAdapter } from '../../lib/storage';
import { buildDocumentChunks } from './chunker';
import { extractByMimeType, IngestionError } from './extractors';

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

function toSafeErrorMessage(err: unknown): string {
  if (err instanceof IngestionError) {
    return err.message;
  }
  if (err instanceof Error) {
    const lower = err.message.toLowerCase();
    if (lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted')) {
      return 'Embedding service is temporarily busy. Click Reprocess to try again.';
    }
    if (lower.includes('api_key') || lower.includes('permission_denied')) {
      return 'AI embedding configuration error. Please check server configuration.';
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

    const stream = await deps.storage.read(doc.storageKey);
    const buffer = await readStreamToBuffer(stream);

    const extraction = await extractByMimeType(buffer, doc.mimeType, doc.originalFileName);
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

    const vectors = await deps.embeddings.embed(
      chunks.map((c) => c.content),
      'RETRIEVAL_DOCUMENT'
    );

    await prisma.$transaction(async (tx) => {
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

      for (let i = 0; i < chunks.length; i += 1) {
        const chunk = chunks[i];
        const vec = toVectorLiteral(vectors[i]);
        await tx.$executeRaw`
          INSERT INTO "DocumentChunk"
            (id, "documentId", "chunkIndex", "pageNumber", locator, content, "tokenCount", embedding)
          VALUES
            (${crypto.randomUUID()}, ${documentId}, ${chunk.chunkIndex}, ${chunk.pageNumber},
             ${chunk.locator}, ${chunk.content}, ${chunk.tokenCount}, ${vec}::vector)
        `;
      }

      await tx.document.update({
        where: { id: documentId },
        data: {
          status: 'READY',
          pageCount: extraction.pageCount,
          processingError: null,
        },
      });
    });
  } catch (err) {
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

