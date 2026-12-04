import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { EmbeddingClient } from '../../ai/embeddings';
import { createApp } from '../../app';
import { prisma } from '../../lib/prisma';
import { LocalStorageAdapter } from '../../lib/storage';
import { createIngestionQueue, IngestionQueue } from './queue';
import { toSafeErrorMessage } from './worker';

const CSRF = { 'X-Requested-With': 'KnowSpace' };

function makeValidPdf(text: string): Buffer {
  const escaped = text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const stream = `BT /F1 12 Tf 50 720 Td (${escaped}) Tj ET`;
  const objs = [
    `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`,
    `2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n`,
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n`,
    `4 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream\nendobj\n`,
    `5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const o of objs) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += o;
  }
  const xref = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 6\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, 'utf8');
}

describe('Ingestion pipeline & reprocess (integration)', () => {
  let uploadDir = '';
  let storage: LocalStorageAdapter;
  let queue: IngestionQueue;
  let app: ReturnType<typeof createApp>;

  const emailA = `ing-a-${Date.now()}@example.com`;
  const emailB = `ing-b-${Date.now()}@example.com`;
  let agentA: ReturnType<typeof request.agent>;
  let agentB: ReturnType<typeof request.agent>;
  let wsId = '';
  let readyDocId = '';
  let failedDocId = '';

  const mockEmbeddings: EmbeddingClient = {
    async embed(texts) {
      return texts.map((_, idx) =>
        Array.from({ length: 768 }, (__, dim) => (dim === idx % 768 ? 1 : 0.01))
      );
    },
  };

  beforeAll(async () => {
    uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'knowspace-ing-test-'));
    storage = new LocalStorageAdapter(uploadDir);
    queue = createIngestionQueue({ storage, embeddings: mockEmbeddings });
    app = createApp({
      clientOrigin: 'http://localhost:3000',
      jwtSecret: 'ingestion-test-jwt-secret-at-least-32-chars',
      jwtExpiresIn: '7d',
      maxUploadMb: 2,
      storage,
      ingestionQueue: queue,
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
      .send({ name: 'Ing Owner A', email: emailA, password: 'password123' });

    await agentB
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Ing Other B', email: emailB, password: 'password123' });

    const ws = await agentA
      .post('/api/workspaces')
      .set(CSRF)
      .send({ name: 'Ingestion Workspace' });
    wsId = ws.body.workspace.id;
  });

  afterAll(async () => {
    await queue.waitForIdle();
    await prisma.user.deleteMany({
      where: { email: { in: [emailA, emailB] } },
    });
    await prisma.$disconnect();
    if (uploadDir) {
      await fs.rm(uploadDir, { recursive: true, force: true });
    }
  });

  it('processes an uploaded PDF to READY and inserts chunks + 768-dim vectors', async () => {
    const pdf = makeValidPdf(
      'PostgreSQL with pgvector stores relational tables alongside 768-dimension HNSW vector indexes.'
    );
    const up = await agentA
      .post(`/api/workspaces/${wsId}/documents`)
      .set(CSRF)
      .attach('file', pdf, { filename: 'pgvector.pdf', contentType: 'application/pdf' });

    expect(up.status).toBe(202);
    readyDocId = up.body.document.id;

    await queue.waitForIdle();

    const docRes = await agentA.get(`/api/documents/${readyDocId}`);
    expect(docRes.status).toBe(200);
    expect(docRes.body.document.status).toBe('READY');
    expect(docRes.body.document.pageCount).toBe(1);
    expect(docRes.body.document.processingError).toBeNull();

    const chunkRows = await prisma.$queryRaw<Array<{ locator: string; dims: number }>>`
      SELECT locator, vector_dims(embedding) AS dims
      FROM "DocumentChunk"
      WHERE "documentId" = ${readyDocId}
    `;
    expect(chunkRows).toHaveLength(1);
    expect(chunkRows[0].locator).toBe('Page 1');
    expect(chunkRows[0].dims).toBe(768);
  });

  it('marks a scanned/empty PDF as FAILED with a clear error message', async () => {
    const scannedPdf = makeValidPdf('  ');
    const up = await agentA
      .post(`/api/workspaces/${wsId}/documents`)
      .set(CSRF)
      .attach('file', scannedPdf, { filename: 'scanned.pdf', contentType: 'application/pdf' });

    expect(up.status).toBe(202);
    failedDocId = up.body.document.id;

    await queue.waitForIdle();

    const docRes = await agentA.get(`/api/documents/${failedDocId}`);
    expect(docRes.status).toBe(200);
    expect(docRes.body.document.status).toBe('FAILED');
    expect(docRes.body.document.processingError).toContain('OCR');
  });

  it('reprocesses a READY document, replaces old chunks, and blocks non-owner with 404', async () => {
    const nonOwner = await agentB.post(`/api/documents/${readyDocId}/reprocess`).set(CSRF);
    expect(nonOwner.status).toBe(404);

    const rep = await agentA.post(`/api/documents/${readyDocId}/reprocess`).set(CSRF);
    expect(rep.status).toBe(202);
    expect(rep.body.document.status).toBe('QUEUED');

    await queue.waitForIdle();

    const after = await agentA.get(`/api/documents/${readyDocId}`);
    expect(after.status).toBe(200);
    expect(after.body.document.status).toBe('READY');

    const count = await prisma.documentChunk.count({ where: { documentId: readyDocId } });
    expect(count).toBe(1);
  });

  it('recovers interrupted EXTRACTING/EMBEDDING documents on startup', async () => {
    await prisma.document.update({
      where: { id: readyDocId },
      data: { status: 'EMBEDDING' },
    });

    await queue.recoverOnStartup();

    const recovered = await agentA.get(`/api/documents/${readyDocId}`);
    expect(recovered.status).toBe(200);
    expect(recovered.body.document.status).toBe('FAILED');
    expect(recovered.body.document.processingError).toBe(
      'Processing was interrupted. Click Reprocess.'
    );
  });

  it('inserts >50 chunks across multiple batches cleanly', async () => {
    const bigLines = Array.from({ length: 120 }, (_, i) =>
      `Line ${i + 1}: Batched pgvector insertion test with plenty of distinct text to force >50 chunks across batches. ${'word '.repeat(75)}`
    ).join('\n');

    const up = await agentA
      .post(`/api/workspaces/${wsId}/documents`)
      .set(CSRF)
      .attach('file', Buffer.from(bigLines, 'utf8'), {
        filename: 'many-chunks.txt',
        contentType: 'text/plain',
      });

    expect(up.status).toBe(202);
    const docId = up.body.document.id as string;

    await queue.waitForIdle();

    const docRes = await agentA.get(`/api/documents/${docId}`);
    expect(docRes.status).toBe(200);
    expect(docRes.body.document.status).toBe('READY');

    const count = await prisma.documentChunk.count({ where: { documentId: docId } });
    expect(count).toBeGreaterThan(55);
  });

  it('maps Gemini invalid key, quota, and transaction timeout errors safely', () => {
    expect(
      toSafeErrorMessage({
        status: 400,
        message: '{"error":{"code":400,"message":"API key not valid. Please pass a valid API key."}}',
      })
    ).toBe('AI embedding configuration error. Please check server configuration.');

    expect(toSafeErrorMessage({ status: 429, message: 'RESOURCE_EXHAUSTED' })).toBe(
      'Embedding service is temporarily busy. Click Reprocess to try again.'
    );

    expect(toSafeErrorMessage({ code: 'P2028', message: 'Transaction already closed' })).toBe(
      'Timed out while saving indexed chunks. Click Reprocess to try again.'
    );
  });
});

