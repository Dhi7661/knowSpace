import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Prisma } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { EmbeddingClient } from '../../ai/embeddings';
import { createApp } from '../../app';
import { prisma } from '../../lib/prisma';
import { LocalStorageAdapter } from '../../lib/storage';
import { toVectorLiteral } from '../ingestion/worker';

const CSRF = { 'X-Requested-With': 'KnowSpace' };

function makeUnitVec(activeDim: number, dims = 768): number[] {
  return Array.from({ length: dims }, (_, i) => (i === activeDim ? 1 : 0));
}

describe('POST /api/documents/find (integration & isolation)', () => {
  const emailA = `find-a-${Date.now()}@example.com`;
  const emailB = `find-b-${Date.now()}@example.com`;
  let uploadDir = '';
  let app: ReturnType<typeof createApp>;
  let agentA: ReturnType<typeof request.agent>;
  let agentB: ReturnType<typeof request.agent>;
  let wsA1Id = '';
  let wsA2Id = '';
  let wsBId = '';
  let docRaftId = '';
  let docSqlId = '';
  let docFailedId = '';
  let docBIdenticalId = '';

  const mockEmbeddings: EmbeddingClient = {
    async embed(texts) {
      return texts.map((t) => {
        const lower = t.toLowerCase();
        if (lower.includes('raft') || lower.includes('leader') || lower.includes('split')) {
          return makeUnitVec(0);
        }
        if (lower.includes('index') || lower.includes('btree') || lower.includes('sql')) {
          return makeUnitVec(1);
        }
        return makeUnitVec(2);
      });
    },
  };

  beforeAll(async () => {
    uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'knowspace-find-test-'));
    app = createApp({
      clientOrigin: 'http://localhost:3000',
      jwtSecret: 'find-test-jwt-secret-at-least-32-chars-long',
      jwtExpiresIn: '7d',
      storage: new LocalStorageAdapter(uploadDir),
      embeddings: mockEmbeddings,
      chatRateLimitPerMin: 50,
      isProduction: false,
      isTest: true,
    });

    agentA = request.agent(app);
    agentB = request.agent(app);

    await prisma.user.deleteMany({ where: { email: { in: [emailA, emailB] } } });

    await agentA
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Find User A', email: emailA, password: 'password123' });
    await agentB
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Find User B', email: emailB, password: 'password123' });

    wsA1Id = (
      await agentA.post('/api/workspaces').set(CSRF).send({ name: 'Systems WS' })
    ).body.workspace.id;
    wsA2Id = (
      await agentA.post('/api/workspaces').set(CSRF).send({ name: 'Database WS' })
    ).body.workspace.id;
    wsBId = (
      await agentB.post('/api/workspaces').set(CSRF).send({ name: 'Other Account WS' })
    ).body.workspace.id;

    const createDocWithChunk = async (params: {
      workspaceId: string;
      fileName: string;
      status: 'READY' | 'FAILED';
      locator: string;
      pageNumber: number | null;
      content: string;
      vec: number[];
    }) => {
      const doc = await prisma.document.create({
        data: {
          workspaceId: params.workspaceId,
          originalFileName: params.fileName,
          storageKey: `${crypto.randomUUID()}.pdf`,
          mimeType: 'application/pdf',
          fileSize: 512,
          sha256: crypto.randomUUID(),
          pageCount: 2,
          status: params.status,
        },
      });
      await prisma.$executeRaw(
        Prisma.sql`
          INSERT INTO "DocumentChunk"
            (id, "documentId", "chunkIndex", "pageNumber", locator, content, "tokenCount", embedding)
          VALUES (
            ${crypto.randomUUID()},
            ${doc.id},
            0,
            ${params.pageNumber},
            ${params.locator},
            ${params.content},
            20,
            ${toVectorLiteral(params.vec)}::vector
          )
        `
      );
      return doc.id;
    };

    docRaftId = await createDocWithChunk({
      workspaceId: wsA1Id,
      fileName: 'distributed-consensus.pdf',
      status: 'READY',
      locator: 'Page 2',
      pageNumber: 2,
      content: 'Raft elects one leader per term using randomized timeouts to prevent split-brain.',
      vec: makeUnitVec(0),
    });

    docSqlId = await createDocWithChunk({
      workspaceId: wsA2Id,
      fileName: 'relational-storage.md',
      status: 'READY',
      locator: 'Section: B-Tree Indexes',
      pageNumber: null,
      content: 'B-tree indexes support O(log N) lookups and ordered range scans.',
      vec: makeUnitVec(1),
    });

    docFailedId = await createDocWithChunk({
      workspaceId: wsA1Id,
      fileName: 'broken-raft-draft.pdf',
      status: 'FAILED',
      locator: 'Page 1',
      pageNumber: 1,
      content: 'Raft leader draft that failed ingestion.',
      vec: makeUnitVec(0),
    });

    docBIdenticalId = await createDocWithChunk({
      workspaceId: wsBId,
      fileName: 'user-b-raft.pdf',
      status: 'READY',
      locator: 'Page 1',
      pageNumber: 1,
      content: 'Raft elects one leader per term using randomized timeouts to prevent split-brain.',
      vec: makeUnitVec(0),
    });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { in: [emailA, emailB] } } });
    await prisma.$disconnect();
    if (uploadDir) {
      await fs.rm(uploadDir, { recursive: true, force: true });
    }
  });

  it('requires authentication and validates body', async () => {
    const unauth = await request(app)
      .post('/api/documents/find')
      .set(CSRF)
      .send({ query: 'raft leader election' });
    expect(unauth.status).toBe(401);

    const badBody = await agentA
      .post('/api/documents/find')
      .set(CSRF)
      .send({ query: 'hi' });
    expect(badBody.status).toBe(400);
    expect(badBody.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('finds matching READY documents across workspaces by semantic description and excludes FAILED docs', async () => {
    const res = await agentA
      .post('/api/documents/find')
      .set(CSRF)
      .send({ query: 'the document explaining how Raft leader election avoids split-brain' });

    expect(res.status).toBe(200);
    expect(res.body.matches.length).toBeGreaterThanOrEqual(1);
    expect(res.body.matches[0].documentId).toBe(docRaftId);
    expect(res.body.matches[0].workspaceId).toBe(wsA1Id);
    expect(res.body.matches[0].workspaceName).toBe('Systems WS');
    expect(res.body.matches[0].snippets[0].locator).toBe('Page 2');
    expect(res.body.matches[0].snippets[0].pageNumber).toBe(2);

    const returnedIds = (res.body.matches as Array<{ documentId: string }>).map(
      (m) => m.documentId
    );
    expect(returnedIds).not.toContain(docFailedId);
    expect(returnedIds).not.toContain(docBIdenticalId);

    // Filter narrowed to Database WS returns SQL doc cleanly and hides Systems WS doc
    const filtered = await agentA
      .post('/api/documents/find')
      .set(CSRF)
      .send({ query: 'btree index range scans', workspaceId: wsA2Id });
    expect(filtered.status).toBe(200);
    expect(filtered.body.matches).toHaveLength(1);
    expect(filtered.body.matches[0].documentId).toBe(docSqlId);
  });

  it('enforces multi-tenant isolation and returns 404 for another user workspaceId', async () => {
    // Account B searches identical Raft content -> ONLY sees Account B document
    const resB = await agentB
      .post('/api/documents/find')
      .set(CSRF)
      .send({ query: 'Raft leader split-brain timeouts' });

    expect(resB.status).toBe(200);
    expect(resB.body.matches).toHaveLength(1);
    expect(resB.body.matches[0].documentId).toBe(docBIdenticalId);

    // Passing Account A's workspaceId as Account B returns 404
    const probeWs = await agentB
      .post('/api/documents/find')
      .set(CSRF)
      .send({ query: 'Raft leader election', workspaceId: wsA1Id });
    expect(probeWs.status).toBe(404);
  });
});

