import { Prisma } from '@prisma/client';
import { EmbeddingClient } from '../../ai/embeddings';
import { prisma } from '../../lib/prisma';
import { toVectorLiteral } from '../ingestion/worker';

export interface RetrievedChunk {
  sourceNo: number;
  chunkId: string;
  documentId: string;
  fileName: string;
  locator: string;
  pageNumber: number | null;
  content: string;
  excerpt: string;
  score: number;
}

interface RawChunkRow {
  chunkId: string;
  documentId: string;
  fileName: string;
  locator: string;
  pageNumber: number | null;
  content: string;
  score: number;
}

export function buildRetrievalQuery(
  question: string,
  previousUserQuestion?: string
): string {
  const trimmed = question.trim();
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  const prev = previousUserQuestion?.trim();
  if (wordCount < 6 && prev) {
    return `${prev}\n${trimmed}`;
  }
  return trimmed;
}

export async function retrieveRelevantChunks(params: {
  userId: string;
  workspaceId: string;
  queryText: string;
  embeddings: EmbeddingClient;
  topK: number;
  minScore?: number;
  documentIds?: string[];
}): Promise<RetrievedChunk[]> {
  const vectors = await params.embeddings.embed(
    [params.queryText],
    'RETRIEVAL_QUERY'
  );
  const queryVector = vectors[0];
  if (!queryVector || queryVector.length === 0) {
    return [];
  }

  const vectorLiteral = toVectorLiteral(queryVector);
  const docIds =
    params.documentIds && params.documentIds.length > 0
      ? params.documentIds
      : undefined;

  const docFilterSql = docIds
    ? Prisma.sql`AND d.id IN (${Prisma.join(docIds)})`
    : Prisma.empty;

  const rows = await prisma.$queryRaw<RawChunkRow[]>(
    Prisma.sql`
      SELECT
        dc.id AS "chunkId",
        dc."documentId" AS "documentId",
        d."originalFileName" AS "fileName",
        dc.locator AS "locator",
        dc."pageNumber" AS "pageNumber",
        dc.content AS "content",
        (1 - (dc.embedding <=> ${vectorLiteral}::vector))::float8 AS "score"
      FROM "DocumentChunk" dc
      INNER JOIN "Document" d ON d.id = dc."documentId"
      INNER JOIN "Workspace" w ON w.id = d."workspaceId"
      WHERE w."userId" = ${params.userId}
        AND d."workspaceId" = ${params.workspaceId}
        AND d.status = 'READY'
        ${docFilterSql}
      ORDER BY dc.embedding <=> ${vectorLiteral}::vector ASC
      LIMIT ${params.topK}
    `
  );

  const filtered =
    params.minScore !== undefined
      ? rows.filter((row) => Number(row.score) >= params.minScore!)
      : rows;

  return filtered.map((row, idx) => ({
    sourceNo: idx + 1,
    chunkId: row.chunkId,
    documentId: row.documentId,
    fileName: row.fileName,
    locator: row.locator,
    pageNumber: row.pageNumber,
    content: row.content,
    excerpt: row.content.slice(0, 300),
    score: Number(row.score),
  }));
}
