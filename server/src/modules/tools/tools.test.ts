import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { ChatModelClient } from '../../ai/chat';
import { createApp } from '../../app';
import { prisma } from '../../lib/prisma';
import { validateGeneratedQuizJson } from './schema';
import { groupChunksForSummary } from './service';

const CSRF = { 'X-Requested-With': 'KnowSpace' };

describe('M8 tools unit helpers', () => {
  it('groups chunks into <= 20,000 character batches for map-reduce summary', () => {
    const chunks = Array.from({ length: 5 }, (_, i) => ({
      locator: `Page ${i + 1}`,
      content: 'X'.repeat(9000),
    }));
    const groups = groupChunksForSummary(chunks, 20_000);
    expect(groups.length).toBeGreaterThanOrEqual(3);
    for (const g of groups) {
      expect(g.length).toBeLessThanOrEqual(20_000);
    }
  });

  it('validates quiz JSON, strips markdown fences, and enforces locators & options', () => {
    const allowed = new Set(['Page 1', 'Page 2']);
    const wrapped = [
      '```json',
      JSON.stringify({
        questions: [
          {
            type: 'MCQ',
            question: 'What enforces uniqueness on each table row?',
            options: ['Primary key', 'View', 'Comment', 'Alias'],
            answer: 'Primary key',
            explanation: 'Page 1 defines primary keys as unique row identifiers.',
            locator: 'Page 1',
          },
          {
            type: 'TRUE_FALSE',
            question: 'Primary keys may contain NULL values.',
            options: null,
            answer: 'false',
            explanation: 'Page 1 states primary keys cannot be NULL.',
            locator: 'Page 2',
          },
        ],
      }),
      '```',
    ].join('\n');

    const parsed = validateGeneratedQuizJson(wrapped, allowed);
    expect(parsed).toHaveLength(2);
    expect(parsed[1].options).toEqual(['True', 'False']);
    expect(parsed[1].answer).toBe('False');

    expect(() =>
      validateGeneratedQuizJson(
        JSON.stringify({
          questions: [
            {
              type: 'MCQ',
              question: 'Bad locator test?',
              options: ['A', 'B', 'C', 'D'],
              answer: 'A',
              explanation: 'Explanation here.',
              locator: 'Page 99',
            },
          ],
        }),
        allowed
      )
    ).toThrow(/locator/i);
  });
});

describe('M8 summary & quiz endpoints (integration)', () => {
  const emailA = `tools-a-${Date.now()}@example.com`;
  const emailB = `tools-b-${Date.now()}@example.com`;

  let generateCalls: string[] = [];
  let quizMode: 'retry_then_pass' | 'always_bad' = 'retry_then_pass';
  let quizAttemptCounter = 0;

  const mockTextClient: ChatModelClient = {
    modelName: 'gemini-tools-test',
    async generateText({ userMessage, jsonMode }) {
      generateCalls.push(userMessage);

      if (!jsonMode) {
        if (userMessage.includes('<section_summaries>')) {
          return { text: 'Combined reduced study summary for all sections.' };
        }
        return {
          text: 'Study summary:\n- Primary keys enforce uniqueness.\n- Indexing speeds queries.',
        };
      }

      quizAttemptCounter += 1;
      if (quizMode === 'always_bad' || quizAttemptCounter === 1) {
        return {
          text: JSON.stringify({
            questions: [
              {
                type: 'MCQ',
                question: 'Broken locator first attempt?',
                options: ['A', 'B', 'C', 'D'],
                answer: 'A',
                explanation: 'Invalid locator should trigger 1 retry.',
                locator: 'Page 999',
              },
            ],
          }),
        };
      }

      return {
        text: JSON.stringify({
          questions: [
            {
              type: 'MCQ',
              question: 'Which constraint uniquely identifies each row?',
              options: ['Primary key', 'Foreign alias', 'Temp index', 'Comment'],
              answer: 'Primary key',
              explanation: 'Page 1 defines primary keys as unique row identifiers.',
              locator: 'Page 1',
            },
            {
              type: 'TRUE_FALSE',
              question: 'A primary key can be NULL.',
              options: ['True', 'False'],
              answer: 'False',
              explanation: 'Page 1 notes primary keys cannot be NULL.',
              locator: 'Page 1',
            },
          ],
        }),
      };
    },
    async *streamAnswer() {
      yield { text: '' };
    },
  };

  const app = createApp({
    clientOrigin: 'http://localhost:3000',
    jwtSecret: 'tools-test-jwt-secret-at-least-32-chars-long',
    jwtExpiresIn: '7d',
    chatClient: mockTextClient,
    isProduction: false,
    isTest: true,
  });

  const agentA = request.agent(app);
  const agentB = request.agent(app);

  let wsId = '';
  let readyDocId = '';
  let longDocId = '';
  let queuedDocId = '';
  let quizId = '';
  let questionIds: string[] = [];

  beforeAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [emailA, emailB] } },
    });

    await agentA
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Tools A', email: emailA, password: 'password123' });

    await agentB
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Tools B', email: emailB, password: 'password123' });

    const wsRes = await agentA
      .post('/api/workspaces')
      .set(CSRF)
      .send({ name: 'Tools Workspace' });
    wsId = wsRes.body.workspace.id;

    const vecLit = `[${Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0)).join(',')}]`;

    const readyDoc = await prisma.document.create({
      data: {
        workspaceId: wsId,
        originalFileName: 'sql-basics.pdf',
        storageKey: 'test/sql-basics.pdf',
        mimeType: 'application/pdf',
        fileSize: 1024,
        sha256: `sha-tools-ready-${Date.now()}`,
        pageCount: 1,
        status: 'READY',
      },
    });
    readyDocId = readyDoc.id;

    await prisma.$executeRaw`
      INSERT INTO "DocumentChunk"
        (id, "documentId", "chunkIndex", "pageNumber", locator, content, "tokenCount", embedding)
      VALUES
        (${crypto.randomUUID()}, ${readyDocId}, 0, 1, 'Page 1',
         'A primary key uniquely identifies each row in a table and cannot be NULL.',
         18, ${vecLit}::vector)
    `;

    // Long doc (>20,000 chars) to exercise map-reduce summary
    const longDoc = await prisma.document.create({
      data: {
        workspaceId: wsId,
        originalFileName: 'long-handbook.txt',
        storageKey: 'test/long-handbook.txt',
        mimeType: 'text/plain',
        fileSize: 30000,
        sha256: `sha-tools-long-${Date.now()}`,
        status: 'READY',
      },
    });
    longDocId = longDoc.id;

    for (let i = 0; i < 3; i += 1) {
      await prisma.$executeRaw`
        INSERT INTO "DocumentChunk"
          (id, "documentId", "chunkIndex", "pageNumber", locator, content, "tokenCount", embedding)
        VALUES
          (${crypto.randomUUID()}, ${longDocId}, ${i}, ${null}, ${`Lines ${i * 100 + 1}–${(i + 1) * 100}`},
           ${`Section ${i + 1}: ` + 'Detailed relational algebra notes. '.repeat(350)},
           2500, ${vecLit}::vector)
      `;
    }

    const queuedDoc = await prisma.document.create({
      data: {
        workspaceId: wsId,
        originalFileName: 'pending.pdf',
        storageKey: 'test/pending.pdf',
        mimeType: 'application/pdf',
        fileSize: 200,
        sha256: `sha-tools-queued-${Date.now()}`,
        status: 'QUEUED',
      },
    });
    queuedDocId = queuedDoc.id;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [emailA, emailB] } },
    });
    await prisma.$disconnect();
  });

  it('generates and caches summary, refreshes on demand, and runs map-reduce on long docs', async () => {
    generateCalls = [];

    const nonReady = await agentA
      .post(`/api/documents/${queuedDocId}/summary`)
      .set(CSRF)
      .send({});
    expect(nonReady.status).toBe(409);

    const first = await agentA
      .post(`/api/documents/${readyDocId}/summary`)
      .set(CSRF)
      .send({});
    expect(first.status).toBe(200);
    expect(first.body.cached).toBe(false);
    expect(first.body.summary).toContain('Primary keys');
    expect(generateCalls).toHaveLength(1);

    // Cached call must NOT invoke LLM
    const cached = await agentA
      .post(`/api/documents/${readyDocId}/summary`)
      .set(CSRF)
      .send({});
    expect(cached.status).toBe(200);
    expect(cached.body.cached).toBe(true);
    expect(generateCalls).toHaveLength(1);

    // Refresh forces regeneration
    const refreshed = await agentA
      .post(`/api/documents/${readyDocId}/summary`)
      .set(CSRF)
      .send({ refresh: true });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.cached).toBe(false);
    expect(generateCalls).toHaveLength(2);

    // Map-reduce on >20k char document
    generateCalls = [];
    const longRes = await agentA
      .post(`/api/documents/${longDocId}/summary`)
      .set(CSRF)
      .send({});
    expect(longRes.status).toBe(200);
    expect(longRes.body.summary).toBe('Combined reduced study summary for all sections.');
    expect(generateCalls.length).toBeGreaterThanOrEqual(3);

    // User B gets 404
    const resB = await agentB
      .post(`/api/documents/${readyDocId}/summary`)
      .set(CSRF)
      .send({});
    expect(resB.status).toBe(404);
  });

  it('retries quiz validation once, hides answers before submit, grades on server, and returns 502 on double failure', async () => {
    quizMode = 'retry_then_pass';
    quizAttemptCounter = 0;
    generateCalls = [];

    const createRes = await agentA
      .post(`/api/documents/${readyDocId}/quizzes`)
      .set(CSRF)
      .send({ count: 2, difficulty: 'Medium', questionType: 'MIXED' });

    expect(createRes.status).toBe(201);
    // Attempt 1 failed locator -> Attempt 2 succeeded (2 LLM calls)
    expect(quizAttemptCounter).toBe(2);
    expect(generateCalls[1]).toContain('failed validation');

    const quiz = createRes.body.quiz;
    quizId = quiz.id;
    expect(quiz.questions).toHaveLength(2);
    for (const q of quiz.questions) {
      expect(q.answer).toBeUndefined();
      expect(q.explanation).toBeUndefined();
    }
    questionIds = quiz.questions.map((q: { id: string }) => q.id);

    // GET /api/quizzes/:id also omits answers
    const getRes = await agentA.get(`/api/quizzes/${quizId}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.quiz.questions[0].answer).toBeUndefined();

    // Non-owner User B gets 404 on quiz & attempt & create
    expect((await agentB.post(`/api/documents/${readyDocId}/quizzes`).set(CSRF).send({})).status).toBe(404);
    expect((await agentB.get(`/api/quizzes/${quizId}`)).status).toBe(404);
    expect(
      (
        await agentB
          .post(`/api/quizzes/${quizId}/attempts`)
          .set(CSRF)
          .send({ answers: [{ questionId: questionIds[0], answer: 'Primary key' }] })
      ).status
    ).toBe(404);

    // Server-side grading: 1 right, 1 wrong
    const attemptRes = await agentA
      .post(`/api/quizzes/${quizId}/attempts`)
      .set(CSRF)
      .send({
        answers: [
          { questionId: questionIds[0], answer: 'Primary key' },
          { questionId: questionIds[1], answer: 'True' },
        ],
      });
    expect(attemptRes.status).toBe(200);
    expect(attemptRes.body.score).toBe(1);
    expect(attemptRes.body.total).toBe(2);
    expect(attemptRes.body.results[0].correct).toBe(true);
    expect(attemptRes.body.results[1].correct).toBe(false);
    expect(attemptRes.body.results[1].correctAnswer).toBe('False');
    expect(attemptRes.body.results[1].explanation).toContain('NULL');

    // Double validation failure returns 502
    quizMode = 'always_bad';
    quizAttemptCounter = 0;
    const failRes = await agentA
      .post(`/api/documents/${readyDocId}/quizzes`)
      .set(CSRF)
      .send({ count: 2, difficulty: 'Hard' });
    expect(failRes.status).toBe(502);
  });
});

