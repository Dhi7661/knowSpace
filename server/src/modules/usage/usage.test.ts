import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app';
import { prisma } from '../../lib/prisma';

const CSRF = { 'X-Requested-With': 'KnowSpace' };

describe('Usage API (integration)', () => {
  const emailA = `usage-a-${Date.now()}@example.com`;
  const emailB = `usage-b-${Date.now()}@example.com`;
  let app: ReturnType<typeof createApp>;
  let agentA: ReturnType<typeof request.agent>;
  let agentB: ReturnType<typeof request.agent>;

  beforeAll(async () => {
    app = createApp({
      clientOrigin: 'http://localhost:3000',
      jwtSecret: 'usage-test-jwt-secret-at-least-32-chars',
      jwtExpiresIn: '7d',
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
      .send({ name: 'Usage User A', email: emailA, password: 'password123' });

    await agentB
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Usage User B', email: emailB, password: 'password123' });

    const wsRes = await agentA
      .post('/api/workspaces')
      .set(CSRF)
      .send({ name: 'Usage Workspace A' });
    const wsAId = wsRes.body.workspace.id as string;

    const doc = await prisma.document.create({
      data: {
        workspaceId: wsAId,
        originalFileName: 'usage-test.pdf',
        storageKey: 'usage-test-key.pdf',
        mimeType: 'application/pdf',
        fileSize: 2 * 1024 * 1024,
        sha256: `usage-sha-${Date.now()}`,
        pageCount: 12,
        status: 'READY',
        summary: 'Cached summary for usage test.',
        summaryUpdatedAt: new Date(),
      },
    });

    await prisma.quiz.create({
      data: {
        documentId: doc.id,
        title: 'Usage Quiz',
        difficulty: 'Medium',
      },
    });

    const chat = await prisma.chat.create({
      data: {
        workspaceId: wsAId,
        title: 'Usage Chat',
      },
    });

    await prisma.message.createMany({
      data: [
        {
          chatId: chat.id,
          role: 'USER',
          content: 'What is in this document?',
          status: 'COMPLETE',
        },
        {
          chatId: chat.id,
          role: 'ASSISTANT',
          content: 'Grounded response [1].',
          status: 'COMPLETE',
          inputTokens: 320,
          outputTokens: 64,
        },
      ],
    });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [emailA, emailB] } },
    });
    await prisma.$disconnect();
  });

  it('requires authentication on GET /api/usage', async () => {
    const res = await request(app).get('/api/usage');
    expect(res.status).toBe(401);
  });

  it('returns accurate account-scoped usage for owner and isolates other accounts', async () => {
    const resA = await agentA.get('/api/usage');
    expect(resA.status).toBe(200);
    expect(resA.body.usage).toMatchObject({
      totalQuestionsAsked: 1,
      totalQuestionsDelta: '1 in last 7d',
      documentsUploaded: 1,
      pagesIndexed: 12,
      storageMb: 2,
      aiToolRuns: 2,
      summariesCount: 1,
      quizzesCount: 1,
      inputTokens: 320,
      outputTokens: 64,
    });
    expect(resA.body.usage.dailyQuestions).toHaveLength(7);
    expect(resA.body.usage.dailyQuestions[6].count).toBe(1);
    expect(resA.body.usage.byWorkspace).toEqual([
      expect.objectContaining({
        name: 'Usage Workspace A',
        documentCount: 1,
        storageMb: 2,
      }),
    ]);

    const resB = await agentB.get('/api/usage');
    expect(resB.status).toBe(200);
    expect(resB.body.usage).toMatchObject({
      totalQuestionsAsked: 0,
      totalQuestionsDelta: '0 in last 7d',
      documentsUploaded: 0,
      pagesIndexed: 0,
      storageMb: 0,
      aiToolRuns: 0,
      summariesCount: 0,
      quizzesCount: 0,
      inputTokens: 0,
      outputTokens: 0,
      byWorkspace: [],
    });
  });
});

