import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { ChatModelClient } from '../../ai/chat';
import { EmbeddingClient } from '../../ai/embeddings';
import { createApp } from '../../app';
import { prisma } from '../../lib/prisma';
import { LocalStorageAdapter } from '../../lib/storage';

const CSRF = { 'X-Requested-With': 'KnowSpace' };

function makeUnitVec(activeDim: number, dims = 768): number[] {
  return Array.from({ length: dims }, (_, i) => (i === activeDim ? 1 : 0));
}

describe('M10 Security hardening & multi-tenant retrieval isolation', () => {
  const emailA = `sec-a-${Date.now()}@example.com`;
  const emailB = `sec-b-${Date.now()}@example.com`;
  let uploadDir = '';
  let storage: LocalStorageAdapter;

  const mockEmbeddings: EmbeddingClient = {
    async embed(texts) {
      return texts.map(() => makeUnitVec(0));
    },
  };

  const mockChatClient: ChatModelClient = {
    modelName: 'gemini-security-test',
    async generateText() {
      return { text: 'Cached summary output.' };
    },
    async *streamAnswer() {
      yield { text: 'Identical document answer [1].', inputTokens: 100, outputTokens: 10 };
    },
  };

  let app: ReturnType<typeof createApp>;
  let agentA: ReturnType<typeof request.agent>;
  let agentB: ReturnType<typeof request.agent>;
  let wsAId = '';
  let wsBId = '';
  let docAId = '';
  let docBId = '';
  let chunkAId = '';
  let chunkBId = '';
  let chatBId = '';

  beforeAll(async () => {
    uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'knowspace-sec-test-'));
    storage = new LocalStorageAdapter(uploadDir);
    app = createApp({
      clientOrigin: 'http://localhost:3000',
      jwtSecret: 'sec-test-jwt-secret-at-least-32-chars-long',
      jwtExpiresIn: '7d',
      storage,
      embeddings: mockEmbeddings,
      chatClient: mockChatClient,
      retrievalTopK: 6,
      isProduction: false,
      isTest: true,
    });

    agentA = request.agent(app);
    agentB = request.agent(app);

    await prisma.user.deleteMany({
      where: { email: { in: [emailA, emailB] } },
    });

    await agentA
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Sec User A', email: emailA, password: 'password123' });

    await agentB
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Sec User B', email: emailB, password: 'password123' });

    wsAId = (
      await agentA.post('/api/workspaces').set(CSRF).send({ name: 'Sec WS A' })
    ).body.workspace.id;
    wsBId = (
      await agentB.post('/api/workspaces').set(CSRF).send({ name: 'Sec WS B' })
    ).body.workspace.id;

    // Upload & index identical content for BOTH Account A and Account B
    const identicalTxt = Buffer.from(
      'KnowSpace isolates vector search using Workspace.userId in PostgreSQL queries.',
      'utf8'
    );
    const upA = await agentA
      .post(`/api/workspaces/${wsAId}/documents`)
      .set(CSRF)
      .attach('file', identicalTxt, { filename: 'shared.txt', contentType: 'text/plain' });
    const upB = await agentB
      .post(`/api/workspaces/${wsBId}/documents`)
      .set(CSRF)
      .attach('file', identicalTxt, { filename: 'shared.txt', contentType: 'text/plain' });

    docAId = upA.body.document.id;
    docBId = upB.body.document.id;

    await prisma.document.updateMany({
      where: { id: { in: [docAId, docBId] } },
      data: { status: 'READY' },
    });

    chunkAId = crypto.randomUUID();
    chunkBId = crypto.randomUUID();
    const vecLit = `[${makeUnitVec(0).join(',')}]`;

    await prisma.$executeRaw`
      INSERT INTO "DocumentChunk"
        (id, "documentId", "chunkIndex", "pageNumber", locator, content, "tokenCount", embedding)
      VALUES
        (${chunkAId}, ${docAId}, 0, NULL, 'Lines 1–1',
         'KnowSpace isolates vector search using Workspace.userId in PostgreSQL queries.',
         14, ${vecLit}::vector),
        (${chunkBId}, ${docBId}, 0, NULL, 'Lines 1–1',
         'KnowSpace isolates vector search using Workspace.userId in PostgreSQL queries.',
         14, ${vecLit}::vector)
    `;

    chatBId = (
      await agentB.post(`/api/workspaces/${wsBId}/chats`).set(CSRF).send({})
    ).body.chat.id;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [emailA, emailB] } },
    });
    await prisma.$disconnect();
    if (uploadDir) {
      await fs.rm(uploadDir, { recursive: true, force: true });
    }
  });

  it('sets helmet headers, X-Request-Id, and enforces CORS allowlist', async () => {
    const okRes = await request(app)
      .get('/api/health')
      .set('Origin', 'http://localhost:3000')
      .set('X-Request-Id', 'trace-123');

    expect(okRes.status).toBe(200);
    expect(okRes.headers['x-request-id']).toBe('trace-123');
    expect(okRes.headers['x-content-type-options']).toBe('nosniff');
    expect(okRes.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(okRes.headers['access-control-allow-origin']).toBe('http://localhost:3000');

    const badOriginRes = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil.example')
      .set('X-Request-Id', 'bad header with spaces!');

    expect(badOriginRes.headers['access-control-allow-origin']).toBeUndefined();
    expect(badOriginRes.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it('enforces CSRF header on state-changing requests and 401 when unauthenticated', async () => {
    const noCsrf = await agentA
      .post(`/api/workspaces`)
      .send({ name: 'Missing CSRF' });
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.error.code).toBe('FORBIDDEN');

    expect((await request(app).get('/api/workspaces')).status).toBe(401);
    expect((await request(app).get('/api/documents')).status).toBe(401);
    expect((await request(app).get(`/api/chats/${chatBId}/messages`)).status).toBe(401);
    expect((await request(app).get('/api/quizzes/nonexistent')).status).toBe(401);
  });

  it('isolates retrieval when two accounts upload identical documents and protects reprocess + file headers', async () => {
    // Retrieval isolation: B asks question and MUST ONLY retrieve B's chunk/doc
    const sseRes = await agentB
      .post(`/api/chats/${chatBId}/messages`)
      .set(CSRF)
      .send({ content: 'How does KnowSpace isolate vector search?' });

    expect(sseRes.status).toBe(200);
    expect(sseRes.text).toContain(docBId);
    expect(sseRes.text).toContain(chunkBId);
    expect(sseRes.text).not.toContain(docAId);
    expect(sseRes.text).not.toContain(chunkAId);

    const msgsRes = await agentB.get(`/api/chats/${chatBId}/messages`);
    const citations = msgsRes.body.messages[1].citations as Array<{
      documentId: string;
      chunkId: string;
    }>;
    expect(citations).toHaveLength(1);
    expect(citations[0].documentId).toBe(docBId);
    expect(citations[0].chunkId).toBe(chunkBId);

    // Owner file download includes Cache-Control: private, no-store
    const fileResA = await agentA.get(`/api/documents/${docAId}/file`);
    expect(fileResA.status).toBe(200);
    expect(fileResA.headers['cache-control']).toBe('private, no-store');

    // Non-owner B gets 404 on A's reprocess
    const repB = await agentB.post(`/api/documents/${docAId}/reprocess`).set(CSRF);
    expect(repB.status).toBe(404);
  });

  it('enforces chat and AI tool rate limits with 429 RATE_LIMITED when enabled', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      const limitedApp = createApp({
        clientOrigin: 'http://localhost:3000',
        jwtSecret: 'sec-test-jwt-secret-at-least-32-chars-long',
        jwtExpiresIn: '7d',
        storage,
        embeddings: mockEmbeddings,
        chatClient: mockChatClient,
        chatRateLimitPerMin: 2,
        isProduction: false,
        isTest: false,
      });

      const limitedAgent = request.agent(limitedApp);
      const loginRes = await limitedAgent
        .post('/api/auth/login')
        .set(CSRF)
        .send({ email: emailB, password: 'password123' });
      expect(loginRes.status).toBe(200);

      // Chat limiter: 2 allowed, 3rd rejected with 429
      for (let i = 0; i < 2; i += 1) {
        const ok = await limitedAgent
          .post(`/api/chats/${chatBId}/messages`)
          .set(CSRF)
          .send({ content: `Allowed chat question ${i}` });
        expect(ok.status).toBe(200);
      }
      const blockedChat = await limitedAgent
        .post(`/api/chats/${chatBId}/messages`)
        .set(CSRF)
        .send({ content: 'Third chat hits rate limit' });
      expect(blockedChat.status).toBe(429);
      expect(blockedChat.body.error.code).toBe('RATE_LIMITED');

      // Tools limiter: 2 allowed, 3rd rejected with 429
      for (let i = 0; i < 2; i += 1) {
        const ok = await limitedAgent
          .post(`/api/documents/${docBId}/summary`)
          .set(CSRF)
          .send({});
        expect(ok.status).toBe(200);
      }
      const blockedTools = await limitedAgent
        .post(`/api/documents/${docBId}/summary`)
        .set(CSRF)
        .send({});
      expect(blockedTools.status).toBe(429);
      expect(blockedTools.body.error.code).toBe('RATE_LIMITED');
    } finally {
      logSpy.mockRestore();
    }
  });

  it('protects demo account deletion and preloaded demo sample library mutations', async () => {
    const prevDemoEmail = process.env.DEMO_EMAIL;
    const testDemoEmail = `sec-demo-${Date.now()}@example.com`;
    process.env.DEMO_EMAIL = testDemoEmail;
    const demoAgent = request.agent(app);

    try {
      const reg = await demoAgent
        .post('/api/auth/register')
        .set(CSRF)
        .send({ name: 'Demo Guard', email: testDemoEmail, password: 'password123' });
      expect(reg.status).toBe(201);

      const sampleWsRes = await demoAgent
        .post('/api/workspaces')
        .set(CSRF)
        .send({ name: 'KnowSpace Sample Library' });
      expect(sampleWsRes.status).toBe(201);
      const sampleWsId = sampleWsRes.body.workspace.id as string;

      const sampleDoc = await prisma.document.create({
        data: {
          workspaceId: sampleWsId,
          originalFileName: 'sample.txt',
          storageKey: 'demo-guard-key.txt',
          mimeType: 'text/plain',
          fileSize: 64,
          sha256: `demo-guard-${Date.now()}`,
          status: 'READY',
        },
      });

      const delAccount = await demoAgent.delete('/api/auth/me').set(CSRF);
      expect(delAccount.status).toBe(403);
      expect(delAccount.body.error.code).toBe('FORBIDDEN');

      const patchSampleWs = await demoAgent
        .patch(`/api/workspaces/${sampleWsId}`)
        .set(CSRF)
        .send({ name: 'Renamed Sample' });
      expect(patchSampleWs.status).toBe(403);

      const delSampleWs = await demoAgent
        .delete(`/api/workspaces/${sampleWsId}`)
        .set(CSRF);
      expect(delSampleWs.status).toBe(403);

      const delSampleDoc = await demoAgent
        .delete(`/api/documents/${sampleDoc.id}`)
        .set(CSRF);
      expect(delSampleDoc.status).toBe(403);

      // Demo users can still create and delete their own custom workspaces
      const customWsRes = await demoAgent
        .post('/api/workspaces')
        .set(CSRF)
        .send({ name: 'Custom Demo Sandbox' });
      expect(customWsRes.status).toBe(201);
      const delCustomWs = await demoAgent
        .delete(`/api/workspaces/${customWsRes.body.workspace.id}`)
        .set(CSRF);
      expect(delCustomWs.status).toBe(204);
    } finally {
      if (prevDemoEmail === undefined) {
        delete process.env.DEMO_EMAIL;
      } else {
        process.env.DEMO_EMAIL = prevDemoEmail;
      }
      await prisma.user.deleteMany({ where: { email: testDemoEmail } });
    }
  });
});

