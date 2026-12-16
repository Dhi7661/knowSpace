import { Prisma } from '@prisma/client';
import { EmbeddingClient } from '../../ai/embeddings';
import { AppError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { toVectorLiteral } from '../ingestion/worker';

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'that',
  'this',
  'with',
  'from',
  'into',
  'about',
  'where',
  'which',
  'what',
  'when',
  'have',
  'has',
  'was',
  'were',
  'are',
  'file',
  'files',
  'document',
  'documents',
  'doc',
  'docs',
  'pdf',
  'notes',
  'find',
  'looking',
  'contains',
  'mentioning',
  'mentions',
  'talks',
]);

const MIN_VECTOR_KEEP_SCORE = 0.48;
const EXCERPT_MAX_CHARS = 260;

export interface FindDocumentSnippet {
  chunkId: string;
  locator: string;
  pageNumber: number | null;
  excerpt: string;
  score: number;
}

export interface FoundDocumentMatch {
  documentId: string;
  originalFileName: string;
  mimeType: string;
  pageCount: number | null;
  workspaceId: string;
  workspaceName: string;
  summary: string | null;
  updatedAt: Date;
  score: number;
  snippets: FindDocumentSnippet[];
}

interface RawVectorCandidate {
  chunkId: string;
  documentId: string;
  locator: string;
  pageNumber: number | null;
  content: string;
  fileName: string;
  mimeType: string;
  pageCount: number | null;
  summary: string | null;
  updatedAt: Date;
  workspaceId: string;
  workspaceName: string;
  vectorScore: number;
}

export function extractSearchKeywords(query: string): string[] {
  const words = query
    .toLowerCase()
    .split(/[^a-z0-9_-]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  return [...new Set(words)].slice(0, 8);
}

interface CandidateBucket {
  documentId: string;
  originalFileName: string;
  mimeType: string;
  pageCount: number | null;
  summary: string | null;
  updatedAt: Date;
  workspaceId: string;
  workspaceName: string;
  bestVectorScore: number;
  chunksById: Map<string, FindDocumentSnippet>;
}

export async function findMatchingDocuments(params: {
  userId: string;
  query: string;
  workspaceId?: string;
  limit: number;
  embeddings: EmbeddingClient;
}): Promise<FoundDocumentMatch[]> {
  if (params.workspaceId) {
    const ownsWorkspace = await prisma.workspace.findFirst({
      where: { id: params.workspaceId, userId: params.userId },
      select: { id: true },
    });
    if (!ownsWorkspace) {
      throw new AppError(404, 'NOT_FOUND', 'Workspace not found.');
    }
  }

  const readyCount = await prisma.document.count({
    where: {
      status: 'READY',
      ...(params.workspaceId ? { workspaceId: params.workspaceId } : {}),
      workspace: { userId: params.userId },
    },
  });
  if (readyCount === 0) {
    return [];
  }

  const vectors = await params.embeddings.embed([params.query], 'RETRIEVAL_QUERY');
  const queryVector = vectors[0];
  if (!queryVector || queryVector.length === 0) {
    return [];
  }

  const vectorLiteral = toVectorLiteral(queryVector);
  const wsFilterSql = params.workspaceId
    ? Prisma.sql`AND d."workspaceId" = ${params.workspaceId}`
    : Prisma.empty;

  const vectorRows = await prisma.$queryRaw<RawVectorCandidate[]>(
    Prisma.sql`
      SELECT
        dc.id AS "chunkId",
        dc."documentId" AS "documentId",
        dc.locator AS "locator",
        dc."pageNumber" AS "pageNumber",
        dc.content AS "content",
        d."originalFileName" AS "fileName",
        d."mimeType" AS "mimeType",
        d."pageCount" AS "pageCount",
        d.summary AS "summary",
        d."updatedAt" AS "updatedAt",
        w.id AS "workspaceId",
        w.name AS "workspaceName",
        (1 - (dc.embedding <=> ${vectorLiteral}::vector))::float8 AS "vectorScore"
      FROM "DocumentChunk" dc
      INNER JOIN "Document" d ON d.id = dc."documentId"
      INNER JOIN "Workspace" w ON w.id = d."workspaceId"
      WHERE w."userId" = ${params.userId}
        AND d.status = 'READY'
        ${wsFilterSql}
      ORDER BY dc.embedding <=> ${vectorLiteral}::vector ASC
      LIMIT 36
    `
  );

  const keywords = extractSearchKeywords(params.query);
  const buckets = new Map<string, CandidateBucket>();

  const ensureBucket = (row: Omit<RawVectorCandidate, 'chunkId' | 'locator' | 'pageNumber' | 'content' | 'vectorScore'>) => {
    let bucket = buckets.get(row.documentId);
    if (!bucket) {
      bucket = {
        documentId: row.documentId,
        originalFileName: row.fileName,
        mimeType: row.mimeType,
        pageCount: row.pageCount,
        summary: row.summary,
        updatedAt: row.updatedAt,
        workspaceId: row.workspaceId,
        workspaceName: row.workspaceName,
        bestVectorScore: 0,
        chunksById: new Map(),
      };
      buckets.set(row.documentId, bucket);
    }
    return bucket;
  };

  for (const row of vectorRows) {
    const score = Number(row.vectorScore) || 0;
    const bucket = ensureBucket(row);
    if (score > bucket.bestVectorScore) {
      bucket.bestVectorScore = score;
    }
    const existingChunk = bucket.chunksById.get(row.chunkId);
    if (!existingChunk || score > existingChunk.score) {
      bucket.chunksById.set(row.chunkId, {
        chunkId: row.chunkId,
        locator: row.locator,
        pageNumber: row.pageNumber,
        excerpt: row.content.slice(0, EXCERPT_MAX_CHARS),
        score,
      });
    }
  }

  // Also check literal keyword hits on file names, summaries, and chunk contents
  if (keywords.length > 0) {
    const keywordDocs = await prisma.document.findMany({
      where: {
        status: 'READY',
        ...(params.workspaceId ? { workspaceId: params.workspaceId } : {}),
        workspace: { userId: params.userId },
        OR: keywords.flatMap((kw) => [
          { originalFileName: { contains: kw, mode: 'insensitive' as const } },
          { summary: { contains: kw, mode: 'insensitive' as const } },
          { chunks: { some: { content: { contains: kw, mode: 'insensitive' as const } } } },
        ]),
      },
      take: 20,
      select: {
        id: true,
        originalFileName: true,
        mimeType: true,
        pageCount: true,
        summary: true,
        updatedAt: true,
        workspace: { select: { id: true, name: true } },
        chunks: {
          where: {
            OR: keywords.map((kw) => ({
              content: { contains: kw, mode: 'insensitive' as const },
            })),
          },
          take: 2,
          orderBy: { chunkIndex: 'asc' },
          select: {
            id: true,
            locator: true,
            pageNumber: true,
            content: true,
          },
        },
      },
    });

    for (const doc of keywordDocs) {
      const bucket = ensureBucket({
        documentId: doc.id,
        fileName: doc.originalFileName,
        mimeType: doc.mimeType,
        pageCount: doc.pageCount,
        summary: doc.summary,
        updatedAt: doc.updatedAt,
        workspaceId: doc.workspace.id,
        workspaceName: doc.workspace.name,
      });
      for (const chunk of doc.chunks) {
        if (!bucket.chunksById.has(chunk.id)) {
          bucket.chunksById.set(chunk.id, {
            chunkId: chunk.id,
            locator: chunk.locator,
            pageNumber: chunk.pageNumber,
            excerpt: chunk.content.slice(0, EXCERPT_MAX_CHARS),
            score: 0.5,
          });
        }
      }
    }
  }

  const ranked: FoundDocumentMatch[] = [];

  for (const bucket of buckets.values()) {
    const sortedSnippets = [...bucket.chunksById.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, 2);

    const fileNameLower = bucket.originalFileName.toLowerCase();
    const searchableText = [
      fileNameLower,
      (bucket.summary ?? '').toLowerCase(),
      ...sortedSnippets.map((s) => s.excerpt.toLowerCase()),
    ].join(' ');

    const matchedKeywords = keywords.filter((kw) => searchableText.includes(kw));
    const keywordRatio = keywords.length > 0 ? matchedKeywords.length / keywords.length : 0;
    const filenameMatch = keywords.some((kw) => fileNameLower.includes(kw));

    const strongVectorChunks = [...bucket.chunksById.values()].filter(
      (c) => c.score >= MIN_VECTOR_KEEP_SCORE
    ).length;
    const multiChunkBonus = Math.min(0.06, Math.max(0, strongVectorChunks - 1) * 0.02);
    const lexicalBoost = (filenameMatch ? 0.1 : 0) + keywordRatio * 0.08;
    const finalScore = Math.min(
      1,
      Number((bucket.bestVectorScore + multiChunkBonus + lexicalBoost).toFixed(4))
    );

    const passesFilter =
      bucket.bestVectorScore >= MIN_VECTOR_KEEP_SCORE ||
      filenameMatch ||
      keywordRatio >= 0.5;

    if (!passesFilter) {
      continue;
    }

    ranked.push({
      documentId: bucket.documentId,
      originalFileName: bucket.originalFileName,
      mimeType: bucket.mimeType,
      pageCount: bucket.pageCount,
      workspaceId: bucket.workspaceId,
      workspaceName: bucket.workspaceName,
      summary: bucket.summary,
      updatedAt: bucket.updatedAt,
      score: finalScore,
      snippets: sortedSnippets.map((s) => ({
        ...s,
        score: Number(s.score.toFixed(4)),
      })),
    });
  }

  ranked.sort((a, b) => b.score - a.score);
  return ranked.slice(0, params.limit);
}

