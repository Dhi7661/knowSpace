import http from 'node:http';
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { ChatHistoryTurn, ChatModelClient } from '../../ai/chat';
import { EmbeddingClient } from '../../ai/embeddings';
import { NOT_FOUND_MESSAGE } from '../../ai/prompts/chat';
import { createApp } from '../../app';
import { prisma } from '../../lib/prisma';

const CSRF = { 'X-Requested-With': 'KnowSpace' };

function makeUnitVec(activeDim: number, dims = 768): number[] {
  return Array.from({ length: dims }, (_, i) => (i === activeDim ? 1 : 0));
}

function parseSseEvents(raw: string): Array<{ event: string; data: unknown }> {
  const blocks = raw.split(/\n\n+/).filter((b) => b.trim().length > 0);
  return blocks.map((block) => {
    let event = 'message';
    let dataLine = '';
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) {
        event = line.slice('event:'.length).trim();
      } else if (line.startsWith('data:')) {
        dataLine += line.slice('data:'.length).trim();
      }
    }
    return {
      event,
      data: dataLine ? JSON.parse(dataLine) : null,
    };
  });
}

describe('M5 RAG chat & SSE streaming API (integration)', () => {
  const emailA = `chat-a-${Date.now()}@example.com`;
  const emailB = `chat-b-${Date.now()}@example.com`;

  let embeddedQueries: string[] = [];
  let capturedCalls: Array<{
    systemInstruction: string;
    history: ChatHistoryTurn[];
    userMessage: string;
  }> = [];
  let nextStreamMode: 'normal' | 'not_found' | 'slow_abort' | 'error' = 'normal';

  const mockEmbeddings: EmbeddingClient = {
    async embed(texts) {
      embeddedQueries.push(...texts);
      return texts.map((t) => {
        if (t.toLowerCase().includes('unrelated')) {
          // Orthogonal vector -> score ~0 against dim 0
          return makeUnitVec(10);
        }
        return makeUnitVec(0);
      });
    },
  };

  const mockChatClient: ChatModelClient = {
    modelName: 'gemini-test-model',
    async generateText() {
      return { text: '' };
    },
    async *streamAnswer({ systemInstruction, history, userMessage, abortSignal }) {
      capturedCalls.push({ systemInstruction, history, userMessage });

      if (nextStreamMode === 'error') {
        throw new Error('Upstream 503');
      }

      if (nextStreamMode === 'not_found') {
        yield { text: 'NOT_', inputTokens: 100, outputTokens: 1 };
        yield { text: 'FOUND', inputTokens: 100, outputTokens: 2 };
        return;
      }

      if (nextStreamMode === 'slow_abort') {
        yield { text: 'Partial answer started ', inputTokens: 90, outputTokens: 5 };
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 2000);
          abortSignal?.addEventListener('abort', () => {
            clearTimeout(timer);
            resolve();
          });
        });
        if (!abortSignal?.aborted) {
          yield { text: 'should not appear', inputTokens: 90, outputTokens: 10 };
        }
        return;
      }

      yield { text: 'A primary key uniquely identifies each row [1]. ', inputTokens: 320, outputTokens: 12 };
      yield { text: 'Ignored fake [99].', inputTokens: 320, outputTokens: 18 };
    },
  };

  const app = createApp({
    clientOrigin: 'http://localhost:3000',
    jwtSecret: 'chat-test-jwt-secret-at-least-32-chars-long',
    jwtExpiresIn: '7d',
    embeddings: mockEmbeddings,
    chatClient: mockChatClient,
    retrievalTopK: 6,
    retrievalMinScore: 0.5,
    isProduction: false,
    isTest: true,
  });

  const agentA = request.agent(app);
  const agentB = request.agent(app);

  let wsId = '';
  let readyDocId = '';
  let queuedDocId = '';
  let readyChunkId = '';
  let chatId = '';
  let assistantMessageId = '';

  beforeAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [emailA, emailB] } },
    });

    await agentA
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Chat Owner A', email: emailA, password: 'password123' });

    await agentB
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Chat Other B', email: emailB, password: 'password123' });

    const wsRes = await agentA
      .post('/api/workspaces')
      .set(CSRF)
      .send({ name: 'RAG Workspace' });
    wsId = wsRes.body.workspace.id;

    const readyDoc = await prisma.document.create({
      data: {
        workspaceId: wsId,
        originalFileName: 'dbms-guide.pdf',
        storageKey: 'test/dbms-guide.pdf',
        mimeType: 'application/pdf',
        fileSize: 1024,
        sha256: `sha-ready-${Date.now()}`,
        pageCount: 2,
        status: 'READY',
      },
    });
    readyDocId = readyDoc.id;

    readyChunkId = crypto.randomUUID();
    const vecLit = `[${makeUnitVec(0).join(',')}]`;
    await prisma.$executeRaw`
      INSERT INTO "DocumentChunk"
        (id, "documentId", "chunkIndex", "pageNumber", locator, content, "tokenCount", embedding)
      VALUES
        (${readyChunkId}, ${readyDocId}, 0, 1, 'Page 1',
         'A primary key uniquely identifies each record in a relational table and cannot be NULL.',
         20, ${vecLit}::vector)
    `;

    // Non-READY document chunk must never be retrieved even with matching embedding
    const queuedDoc = await prisma.document.create({
      data: {
        workspaceId: wsId,
        originalFileName: 'draft.pdf',
        storageKey: 'test/draft.pdf',
        mimeType: 'application/pdf',
        fileSize: 512,
        sha256: `sha-queued-${Date.now()}`,
        status: 'QUEUED',
      },
    });
    queuedDocId = queuedDoc.id;

    await prisma.$executeRaw`
      INSERT INTO "DocumentChunk"
        (id, "documentId", "chunkIndex", "pageNumber", locator, content, "tokenCount", embedding)
      VALUES
        (${crypto.randomUUID()}, ${queuedDocId}, 0, 1, 'Page 1',
         'Secret queued chunk that must not appear in retrieval.',
         12, ${vecLit}::vector)
    `;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [emailA, emailB] } },
    });
    await prisma.$disconnect();
  });

  it('creates, lists, renames chats and blocks non-owner B with 404', async () => {
    const createRes = await agentA
      .post(`/api/workspaces/${wsId}/chats`)
      .set(CSRF)
      .send({});
    expect(createRes.status).toBe(201);
    chatId = createRes.body.chat.id;
    expect(createRes.body.chat.title).toBe('New chat');

    // User B cannot list, create, rename, read messages, or delete A's workspace/chat
    expect((await agentB.get(`/api/workspaces/${wsId}/chats`)).status).toBe(404);
    expect((await agentB.post(`/api/workspaces/${wsId}/chats`).set(CSRF).send({})).status).toBe(404);
    expect((await agentB.patch(`/api/chats/${chatId}`).set(CSRF).send({ title: 'Hacked' })).status).toBe(404);
    expect((await agentB.get(`/api/chats/${chatId}/messages`)).status).toBe(404);
    expect((await agentB.delete(`/api/chats/${chatId}`).set(CSRF)).status).toBe(404);

    // Validation rejects unknown fields
    const badRename = await agentA
      .patch(`/api/chats/${chatId}`)
      .set(CSRF)
      .send({ title: 'DBMS Q&A', extra: true });
    expect(badRename.status).toBe(400);

    const listRes = await agentA.get(`/api/workspaces/${wsId}/chats`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.chats).toHaveLength(1);
  });

  it('streams sources, tokens, done and saves only valid [n] citations', async () => {
    embeddedQueries = [];
    capturedCalls = [];
    nextStreamMode = 'normal';

    const res = await agentA
      .post(`/api/chats/${chatId}/messages`)
      .set(CSRF)
      .send({
        content: 'What is a primary key in relational databases?',
        style: 'Bullets',
        length: 'Short',
      });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/event-stream');

    const events = parseSseEvents(res.text);
    expect(events[0].event).toBe('sources');
    const sourcesPayload = events[0].data as {
      sources: Array<{ index: number; chunkId: string; documentId: string; locator: string }>;
    };
    expect(sourcesPayload.sources).toHaveLength(1);
    expect(sourcesPayload.sources[0].chunkId).toBe(readyChunkId);
    expect(sourcesPayload.sources[0].documentId).toBe(readyDocId);

    const tokenText = events
      .filter((e) => e.event === 'token')
      .map((e) => (e.data as { text: string }).text)
      .join('');
    expect(tokenText).toContain('A primary key uniquely identifies each row [1].');

    const doneEvent = events.find((e) => e.event === 'done');
    expect(doneEvent).toBeDefined();
    const doneData = doneEvent!.data as {
      messageId: string;
      inputTokens: number;
      outputTokens: number;
      status: string;
    };
    assistantMessageId = doneData.messageId;
    expect(doneData.inputTokens).toBe(320);
    expect(doneData.outputTokens).toBe(18);
    expect(doneData.status).toBe('COMPLETE');

    // Auto-titled first chat
    const chatsRes = await agentA.get(`/api/workspaces/${wsId}/chats`);
    expect(chatsRes.body.chats[0].title).toBe('What is a primary key in relational databases?');

    // Only [1] saved, hallucinated [99] dropped
    const msgsRes = await agentA.get(`/api/chats/${chatId}/messages`);
    expect(msgsRes.status).toBe(200);
    expect(msgsRes.body.messages).toHaveLength(2);
    const assistantMsg = msgsRes.body.messages[1];
    expect(assistantMsg.citations).toHaveLength(1);
    expect(assistantMsg.citations[0].sourceNo).toBe(1);
    expect(assistantMsg.citations[0].chunkId).toBe(readyChunkId);
    expect(assistantMsg.citations[0].locator).toBe('Page 1');
  });

  it('short-circuits with NOT_FOUND without calling LLM when below threshold', async () => {
    capturedCalls = [];
    const res = await agentA
      .post(`/api/chats/${chatId}/messages`)
      .set(CSRF)
      .send({
        content: 'Unrelated astrophysics question about black holes?',
      });

    expect(res.status).toBe(200);
    expect(capturedCalls).toHaveLength(0);

    const events = parseSseEvents(res.text);
    expect(events[0]).toEqual({ event: 'sources', data: { sources: [] } });
    expect(events[1]).toEqual({ event: 'token', data: { text: NOT_FOUND_MESSAGE } });
    expect(events[2].event).toBe('done');
  });

  it('converts literal NOT_FOUND model output into NOT_FOUND_MESSAGE with zero citations', async () => {
    nextStreamMode = 'not_found';
    const res = await agentA
      .post(`/api/chats/${chatId}/messages`)
      .set(CSRF)
      .send({
        content: 'What is the CEO salary in relational tables?',
      });

    expect(res.status).toBe(200);
    const events = parseSseEvents(res.text);
    const tokenText = events
      .filter((e) => e.event === 'token')
      .map((e) => (e.data as { text: string }).text)
      .join('');
    expect(tokenText).toBe(NOT_FOUND_MESSAGE);

    const msgsRes = await agentA.get(`/api/chats/${chatId}/messages`);
    const latest = msgsRes.body.messages[msgsRes.body.messages.length - 1];
    expect(latest.content).toBe(NOT_FOUND_MESSAGE);
    expect(latest.citations).toHaveLength(0);
  });

  it('expands short follow-ups (< 6 words) and supports regenerate + feedback', async () => {
    embeddedQueries = [];
    nextStreamMode = 'normal';

    const followUp = await agentA
      .post(`/api/chats/${chatId}/messages`)
      .set(CSRF)
      .send({ content: 'Explain more' });
    expect(followUp.status).toBe(200);
    expect(embeddedQueries[0]).toBe(
      'What is the CEO salary in relational tables?\nExplain more'
    );

    // Regenerate re-runs last question without adding a new USER message
    const beforeMsgs = (await agentA.get(`/api/chats/${chatId}/messages`)).body.messages;
    const beforeUserCount = beforeMsgs.filter((m: { role: string }) => m.role === 'USER').length;

    const regenRes = await agentA
      .post(`/api/chats/${chatId}/messages`)
      .set(CSRF)
      .send({ regenerate: true, style: 'Simple', length: 'Medium' });
    expect(regenRes.status).toBe(200);

    const afterMsgs = (await agentA.get(`/api/chats/${chatId}/messages`)).body.messages;
    const afterUserCount = afterMsgs.filter((m: { role: string }) => m.role === 'USER').length;
    expect(afterUserCount).toBe(beforeUserCount);
    expect(afterMsgs.length).toBe(beforeMsgs.length + 1);

    // Feedback works for owner on ASSISTANT message and blocks USER B with 404
    const fbB = await agentB
      .post(`/api/messages/${assistantMessageId}/feedback`)
      .set(CSRF)
      .send({ value: 1 });
    expect(fbB.status).toBe(404);

    const fbUserMsg = await agentA
      .post(`/api/messages/${afterMsgs[0].id}/feedback`)
      .set(CSRF)
      .send({ value: 1 });
    expect(fbUserMsg.status).toBe(400);

    const fbA = await agentA
      .post(`/api/messages/${assistantMessageId}/feedback`)
      .set(CSRF)
      .send({ value: -1 });
    expect(fbA.status).toBe(200);
    expect(fbA.body.message.feedback).toBe(-1);
  });

  it('aborts upstream LLM and saves a STOPPED message when client disconnects', async () => {
    nextStreamMode = 'slow_abort';

    // Grab Agent A cookie from a quick GET to open a raw abortable HTTP request
    const regC = await agentA.get('/api/auth/me');
    expect(regC.status).toBe(200);
    const cookieRes = await request(app)
      .post('/api/auth/login')
      .set(CSRF)
      .send({ email: emailA, password: 'password123' });
    const setCookie = cookieRes.headers['set-cookie'][0];

    const server = app.listen(0);
    try {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;

      await new Promise<void>((resolve, reject) => {
        const req = http.request(
          {
            hostname: '127.0.0.1',
            port,
            path: `/api/chats/${chatId}/messages`,
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Cookie: setCookie,
              ...CSRF,
            },
          },
          (res) => {
            res.on('data', (chunk: Buffer) => {
              const str = chunk.toString('utf8');
              if (str.includes('Partial answer started')) {
                req.destroy();
                setTimeout(resolve, 150);
              }
            });
          }
        );
        req.on('error', () => resolve());
        req.write(JSON.stringify({ content: 'Stream and stop test question?' }));
        req.end();
      });

      const msgsRes = await agentA.get(`/api/chats/${chatId}/messages`);
      const lastMsg = msgsRes.body.messages[msgsRes.body.messages.length - 1];
      expect(lastMsg.role).toBe('ASSISTANT');
      expect(lastMsg.status).toBe('STOPPED');
      expect(lastMsg.content).toContain('Partial answer started');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
