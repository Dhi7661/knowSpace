import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app';
import { prisma } from '../../lib/prisma';
import { LocalStorageAdapter } from '../../lib/storage';

const CSRF = { 'X-Requested-With': 'KnowSpace' };

describe('Documents API (integration & ownership)', () => {
  let uploadDir = '';
  let app: ReturnType<typeof createApp>;

  const emailA = `doc-a-${Date.now()}@example.com`;
  const emailB = `doc-b-${Date.now()}@example.com`;
  let agentA: ReturnType<typeof request.agent>;
  let agentB: ReturnType<typeof request.agent>;
  let wsA1Id = '';
  let wsA2Id = '';
  let docAId = '';

  const samplePdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n');

  beforeAll(async () => {
    uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'knowspace-docs-test-'));
    app = createApp({
      clientOrigin: 'http://localhost:3000',
      jwtSecret: 'documents-test-jwt-secret-at-least-32-chars',
      jwtExpiresIn: '7d',
      maxUploadMb: 1,
      storage: new LocalStorageAdapter(uploadDir),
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
      .send({ name: 'Doc Owner A', email: emailA, password: 'password123' });

    await agentB
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Other User B', email: emailB, password: 'password123' });

    const ws1 = await agentA
      .post('/api/workspaces')
      .set(CSRF)
      .send({ name: 'Workspace A1' });
    wsA1Id = ws1.body.workspace.id;

    const ws2 = await agentA
      .post('/api/workspaces')
      .set(CSRF)
      .send({ name: 'Workspace A2' });
    wsA2Id = ws2.body.workspace.id;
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

  it('uploads a valid PDF, sets status QUEUED, stores file, and hides storageKey', async () => {
    const res = await agentA
      .post(`/api/workspaces/${wsA1Id}/documents`)
      .set(CSRF)
      .attach('file', samplePdf, { filename: 'lecture.pdf', contentType: 'application/pdf' });

    expect(res.status).toBe(202);
    expect(res.body.document.originalFileName).toBe('lecture.pdf');
    expect(res.body.document.status).toBe('QUEUED');
    expect(res.body.document.storageKey).toBeUndefined();
    docAId = res.body.document.id;

    const files = await fs.readdir(uploadDir);
    expect(files).toHaveLength(1);
    expect(files[0].endsWith('.pdf')).toBe(true);
  });

  it('rejects duplicate SHA-256 in the same workspace with 409, allows in another workspace', async () => {
    const dup = await agentA
      .post(`/api/workspaces/${wsA1Id}/documents`)
      .set(CSRF)
      .attach('file', samplePdf, { filename: 'lecture-copy.pdf', contentType: 'application/pdf' });

    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('CONFLICT');

    const otherWs = await agentA
      .post(`/api/workspaces/${wsA2Id}/documents`)
      .set(CSRF)
      .attach('file', samplePdf, { filename: 'lecture.pdf', contentType: 'application/pdf' });
    expect(otherWs.status).toBe(202);
  });

  it('rejects renamed fake PDFs and .exe uploads with 415', async () => {
    const fakePdf = await agentA
      .post(`/api/workspaces/${wsA1Id}/documents`)
      .set(CSRF)
      .attach('file', Buffer.from('not really a pdf'), {
        filename: 'fake.pdf',
        contentType: 'application/pdf',
      });
    expect(fakePdf.status).toBe(415);

    const exe = await agentA
      .post(`/api/workspaces/${wsA1Id}/documents`)
      .set(CSRF)
      .attach('file', Buffer.from('MZexe'), {
        filename: 'bad.exe',
        contentType: 'application/x-msdownload',
      });
    expect(exe.status).toBe(415);
  });

  it('lists and downloads document bytes for the owner', async () => {
    const listWs = await agentA.get(`/api/workspaces/${wsA1Id}/documents`);
    expect(listWs.status).toBe(200);
    expect(listWs.body.documents).toHaveLength(1);
    expect(listWs.body.documents[0].id).toBe(docAId);

    const listAll = await agentA.get('/api/documents');
    expect(listAll.status).toBe(200);
    expect(listAll.body.documents).toHaveLength(2);

    const detail = await agentA.get(`/api/documents/${docAId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.document.id).toBe(docAId);

    const fileRes = await agentA.get(`/api/documents/${docAId}/file`);
    expect(fileRes.status).toBe(200);
    expect(Buffer.compare(fileRes.body as Buffer, samplePdf)).toBe(0);

    const chunkId = `chunk-${Date.now()}`;
    const vecLit = `[${Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0)).join(',')}]`;
    await prisma.$executeRaw`
      INSERT INTO "DocumentChunk"
        (id, "documentId", "chunkIndex", "pageNumber", locator, content, "tokenCount", embedding)
      VALUES
        (${chunkId}, ${docAId}, 0, 1, 'Page 1', 'Viewer test chunk passage content.', 8, ${vecLit}::vector)
    `;

    const chunksResA = await agentA.get(`/api/documents/${docAId}/chunks`);
    expect(chunksResA.status).toBe(200);
    expect(chunksResA.body.chunks).toHaveLength(1);
    expect(chunksResA.body.chunks[0].locator).toBe('Page 1');

    const oneChunkA = await agentA.get(`/api/documents/${docAId}/chunks/${chunkId}`);
    expect(oneChunkA.status).toBe(200);
    expect(oneChunkA.body.chunk.id).toBe(chunkId);

    const missingChunkA = await agentA.get(`/api/documents/${docAId}/chunks/nonexistent-id`);
    expect(missingChunkA.status).toBe(404);

    const chunksResB = await agentB.get(`/api/documents/${docAId}/chunks`);
    expect(chunksResB.status).toBe(404);

    const oneChunkB = await agentB.get(`/api/documents/${docAId}/chunks/${chunkId}`);
    expect(oneChunkB.status).toBe(404);
  });

  it('returns 404 when User B attempts any operation on User A workspace or document', async () => {
    const postB = await agentB
      .post(`/api/workspaces/${wsA1Id}/documents`)
      .set(CSRF)
      .attach('file', Buffer.from('hello'), { filename: 'notes.txt', contentType: 'text/plain' });
    expect(postB.status).toBe(404);

    const listWsB = await agentB.get(`/api/workspaces/${wsA1Id}/documents`);
    expect(listWsB.status).toBe(404);

    const getDocB = await agentB.get(`/api/documents/${docAId}`);
    expect(getDocB.status).toBe(404);

    const getFileB = await agentB.get(`/api/documents/${docAId}/file`);
    expect(getFileB.status).toBe(404);
    expect(getFileB.text).not.toContain('%PDF-');

    const delDocB = await agentB.delete(`/api/documents/${docAId}`).set(CSRF);
    expect(delDocB.status).toBe(404);

    const listAllB = await agentB.get('/api/documents');
    expect(listAllB.status).toBe(200);
    expect(listAllB.body.documents).toHaveLength(0);
  });

  it('deletes document from DB and storage, and workspace delete cleans up remaining files', async () => {
    const delA = await agentA.delete(`/api/documents/${docAId}`).set(CSRF);
    expect(delA.status).toBe(204);

    const afterDel = await agentA.get(`/api/documents/${docAId}`);
    expect(afterDel.status).toBe(404);

    // wsA2 still has 1 file on disk
    expect(await fs.readdir(uploadDir)).toHaveLength(1);

    const delWs2 = await agentA.delete(`/api/workspaces/${wsA2Id}`).set(CSRF);
    expect(delWs2.status).toBe(204);

    // Stored file must also be removed on workspace cascade delete
    expect(await fs.readdir(uploadDir)).toHaveLength(0);
  });
});
