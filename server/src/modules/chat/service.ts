import { Response } from 'express';
import { ChatModelClient } from '../../ai/chat';
import { EmbeddingClient } from '../../ai/embeddings';
import {
  AnswerLength,
  AnswerStyle,
  buildChatSystemPrompt,
  buildChatUserPrompt,
  NOT_FOUND_MESSAGE,
} from '../../ai/prompts/chat';
import { AppError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { extractValidCitations } from './citations';
import { buildRetrievalQuery, RetrievedChunk, retrieveRelevantChunks } from './retrieval';

const CHAT_HISTORY_LIMIT = 6;
const NOT_FOUND_TOKEN = 'NOT_FOUND';

export async function listWorkspaceChats(workspaceId: string) {
  return prisma.chat.findMany({
    where: { workspaceId },
    orderBy: { updatedAt: 'desc' },
    include: {
      _count: {
        select: { messages: true },
      },
    },
  });
}

export async function createWorkspaceChat(workspaceId: string, title?: string) {
  return prisma.chat.create({
    data: {
      workspaceId,
      title: title?.trim() || 'New chat',
    },
    include: {
      _count: {
        select: { messages: true },
      },
    },
  });
}

export async function renameChatById(chatId: string, title: string) {
  return prisma.chat.update({
    where: { id: chatId },
    data: { title: title.trim() },
    include: {
      _count: {
        select: { messages: true },
      },
    },
  });
}

export async function deleteChatById(chatId: string) {
  await prisma.chat.delete({
    where: { id: chatId },
  });
}

export async function listChatMessages(chatId: string) {
  const messages = await prisma.message.findMany({
    where: { chatId },
    orderBy: { createdAt: 'asc' },
    include: {
      citations: {
        orderBy: { sourceNo: 'asc' },
        include: {
          chunk: {
            select: {
              id: true,
              documentId: true,
              locator: true,
              pageNumber: true,
              document: {
                select: {
                  originalFileName: true,
                },
              },
            },
          },
        },
      },
    },
  });

  return messages.map((msg) => ({
    id: msg.id,
    chatId: msg.chatId,
    role: msg.role,
    content: msg.content,
    status: msg.status,
    modelName: msg.modelName,
    inputTokens: msg.inputTokens,
    outputTokens: msg.outputTokens,
    feedback: msg.feedback,
    createdAt: msg.createdAt,
    citations: msg.citations.map((c) => ({
      id: c.id,
      sourceNo: c.sourceNo,
      chunkId: c.chunkId,
      documentId: c.chunk.documentId,
      fileName: c.chunk.document.originalFileName,
      locator: c.chunk.locator,
      pageNumber: c.chunk.pageNumber,
      quotedText: c.quotedText,
    })),
  }));
}

export async function setMessageFeedback(messageId: string, value: 1 | -1) {
  const existing = await prisma.message.findUnique({
    where: { id: messageId },
    select: { id: true, role: true },
  });

  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Message not found.');
  }

  if (existing.role !== 'ASSISTANT') {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Feedback can only be recorded on assistant messages.'
    );
  }

  return prisma.message.update({
    where: { id: messageId },
    data: { feedback: value },
  });
}

function writeSseEvent(res: Response, event: string, data: unknown) {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function formatSseSource(src: RetrievedChunk) {
  return {
    index: src.sourceNo,
    documentId: src.documentId,
    fileName: src.fileName,
    locator: src.locator,
    pageNumber: src.pageNumber,
    chunkId: src.chunkId,
    excerpt: src.excerpt,
  };
}

function isNotFoundPrefix(text: string): boolean {
  const normalized = text.trimStart().toUpperCase();
  return normalized.length === 0 || NOT_FOUND_TOKEN.startsWith(normalized);
}

async function saveAssistantMessageWithCitations(params: {
  chatId: string;
  content: string;
  status: 'COMPLETE' | 'STOPPED' | 'ERROR';
  modelName: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  sources: RetrievedChunk[];
}) {
  const citations =
    params.status === 'ERROR' || params.content === NOT_FOUND_MESSAGE
      ? []
      : extractValidCitations(params.content, params.sources);

  return prisma.$transaction(async (tx) => {
    const created = await tx.message.create({
      data: {
        chatId: params.chatId,
        role: 'ASSISTANT',
        content: params.content,
        status: params.status,
        modelName: params.modelName,
        inputTokens: params.inputTokens,
        outputTokens: params.outputTokens,
      },
    });

    if (citations.length > 0) {
      await tx.citation.createMany({
        data: citations.map((c) => ({
          messageId: created.id,
          chunkId: c.chunkId,
          sourceNo: c.sourceNo,
          quotedText: c.quotedText,
        })),
      });
    }

    await tx.chat.update({
      where: { id: params.chatId },
      data: { updatedAt: new Date() },
    });

    return created;
  });
}

export async function handleChatQuestionStream(params: {
  res: Response;
  userId: string;
  chat: { id: string; workspaceId: string; title: string };
  content?: string;
  style: AnswerStyle;
  length: AnswerLength;
  regenerate: boolean;
  documentIds?: string[];
  embeddings: EmbeddingClient;
  chatClient: ChatModelClient;
  topK: number;
  minScore?: number;
}) {
  const priorMessages = await prisma.message.findMany({
    where: { chatId: params.chat.id },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      role: true,
      content: true,
      status: true,
    },
  });

  let questionText = params.content?.trim() ?? '';
  let historyPool = priorMessages;

  if (params.regenerate) {
    let lastUserIdx = -1;
    for (let i = priorMessages.length - 1; i >= 0; i -= 1) {
      if (priorMessages[i].role === 'USER') {
        lastUserIdx = i;
        break;
      }
    }
    if (lastUserIdx === -1) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'No previous user question found to regenerate.'
      );
    }
    questionText = priorMessages[lastUserIdx].content;
    historyPool = priorMessages.slice(0, lastUserIdx);
  }

  let previousUserQuestion: string | undefined;
  for (let i = historyPool.length - 1; i >= 0; i -= 1) {
    if (historyPool[i].role === 'USER') {
      previousUserQuestion = historyPool[i].content;
      break;
    }
  }

  const history = historyPool
    .filter((m) => m.status !== 'ERROR' && m.content.trim().length > 0)
    .slice(-CHAT_HISTORY_LIMIT)
    .map((m) => ({
      role: (m.role === 'USER' ? 'user' : 'model') as 'user' | 'model',
      text: m.content,
    }));

  if (!params.regenerate) {
    const nextTitle =
      params.chat.title === 'New chat' && priorMessages.length === 0
        ? questionText.slice(0, 60)
        : undefined;

    await prisma.$transaction(async (tx) => {
      await tx.message.create({
        data: {
          chatId: params.chat.id,
          role: 'USER',
          content: questionText,
          status: 'COMPLETE',
        },
      });
      await tx.chat.update({
        where: { id: params.chat.id },
        data: {
          ...(nextTitle ? { title: nextTitle } : {}),
          updatedAt: new Date(),
        },
      });
    });
  }

  // Open SSE stream now that request & regenerate preconditions are validated.
  const { res } = params;
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const abortController = new AbortController();
  let clientDisconnected = false;
  let streamFinished = false;

  res.on('close', () => {
    if (!streamFinished && !res.writableEnded) {
      clientDisconnected = true;
      abortController.abort();
    }
  });

  try {
    const retrievalQuery = buildRetrievalQuery(questionText, previousUserQuestion);
    const sources = await retrieveRelevantChunks({
      userId: params.userId,
      workspaceId: params.chat.workspaceId,
      queryText: retrievalQuery,
      embeddings: params.embeddings,
      topK: params.topK,
      minScore: params.minScore,
      documentIds: params.documentIds,
    });

    if (clientDisconnected) {
      await saveAssistantMessageWithCitations({
        chatId: params.chat.id,
        content: '',
        status: 'STOPPED',
        modelName: null,
        inputTokens: null,
        outputTokens: null,
        sources: [],
      }).catch(() => undefined);
      return;
    }

    if (sources.length === 0) {
      writeSseEvent(res, 'sources', { sources: [] });
      writeSseEvent(res, 'token', { text: NOT_FOUND_MESSAGE });
      const saved = await saveAssistantMessageWithCitations({
        chatId: params.chat.id,
        content: NOT_FOUND_MESSAGE,
        status: 'COMPLETE',
        modelName: null,
        inputTokens: null,
        outputTokens: null,
        sources: [],
      });
      streamFinished = true;
      writeSseEvent(res, 'done', {
        messageId: saved.id,
        inputTokens: null,
        outputTokens: null,
        status: 'COMPLETE',
      });
      res.end();
      return;
    }

    writeSseEvent(res, 'sources', {
      sources: sources.map(formatSseSource),
    });

    const systemInstruction = buildChatSystemPrompt(params.style, params.length);
    const userMessage = buildChatUserPrompt(sources, questionText);

    let rawAnswer = '';
    let pendingPrefixBuffer = '';
    let prefixReleased = false;
    let inputTokens: number | null = null;
    let outputTokens: number | null = null;

    for await (const chunk of params.chatClient.streamAnswer({
      systemInstruction,
      history,
      userMessage,
      abortSignal: abortController.signal,
    })) {
      if (typeof chunk.inputTokens === 'number') {
        inputTokens = chunk.inputTokens;
      }
      if (typeof chunk.outputTokens === 'number') {
        outputTokens = chunk.outputTokens;
      }

      if (clientDisconnected || abortController.signal.aborted) {
        break;
      }

      const delta = chunk.text ?? '';
      if (!delta) continue;

      rawAnswer += delta;

      if (!prefixReleased) {
        pendingPrefixBuffer += delta;
        if (!isNotFoundPrefix(pendingPrefixBuffer) || pendingPrefixBuffer.trim().length > NOT_FOUND_TOKEN.length) {
          prefixReleased = true;
          writeSseEvent(res, 'token', { text: pendingPrefixBuffer });
          pendingPrefixBuffer = '';
        }
      } else {
        writeSseEvent(res, 'token', { text: delta });
      }
    }

    if (clientDisconnected || abortController.signal.aborted) {
      await saveAssistantMessageWithCitations({
        chatId: params.chat.id,
        content: rawAnswer,
        status: 'STOPPED',
        modelName: params.chatClient.modelName,
        inputTokens,
        outputTokens,
        sources,
      });
      if (!res.writableEnded) {
        res.end();
      }
      return;
    }

    const trimmedUpper = rawAnswer.trim().toUpperCase();
    const finalContent =
      trimmedUpper === NOT_FOUND_TOKEN || rawAnswer.trim().length === 0
        ? NOT_FOUND_MESSAGE
        : rawAnswer;

    if (!prefixReleased && pendingPrefixBuffer.length > 0) {
      writeSseEvent(res, 'token', {
        text: finalContent === NOT_FOUND_MESSAGE ? NOT_FOUND_MESSAGE : pendingPrefixBuffer,
      });
    } else if (finalContent === NOT_FOUND_MESSAGE && rawAnswer.trim().length === 0) {
      writeSseEvent(res, 'token', { text: NOT_FOUND_MESSAGE });
    }

    const saved = await saveAssistantMessageWithCitations({
      chatId: params.chat.id,
      content: finalContent,
      status: 'COMPLETE',
      modelName: params.chatClient.modelName,
      inputTokens,
      outputTokens,
      sources,
    });

    streamFinished = true;
    writeSseEvent(res, 'done', {
      messageId: saved.id,
      inputTokens,
      outputTokens,
      status: 'COMPLETE',
    });
    res.end();
  } catch (err) {
    if (clientDisconnected || abortController.signal.aborted) {
      await saveAssistantMessageWithCitations({
        chatId: params.chat.id,
        content: '',
        status: 'STOPPED',
        modelName: params.chatClient.modelName,
        inputTokens: null,
        outputTokens: null,
        sources: [],
      }).catch(() => undefined);
      if (!res.writableEnded) {
        res.end();
      }
      return;
    }

    const errRecord =
      err && typeof err === 'object'
        ? (err as { name?: unknown; status?: unknown; code?: unknown; message?: unknown })
        : {};
    console.error('[Chat Stream Error]', {
      chatId: params.chat.id,
      name: typeof errRecord.name === 'string' ? errRecord.name : undefined,
      status: errRecord.status,
      code: errRecord.code,
      message:
        typeof errRecord.message === 'string'
          ? errRecord.message.slice(0, 400)
          : String(err),
    });

    await saveAssistantMessageWithCitations({
      chatId: params.chat.id,
      content: '',
      status: 'ERROR',
      modelName: params.chatClient.modelName,
      inputTokens: null,
      outputTokens: null,
      sources: [],
    }).catch(() => undefined);

    streamFinished = true;
    writeSseEvent(res, 'error', {
      code: 'AI_UNAVAILABLE',
      message: 'The AI service is busy. Please try again.',
    });
    if (!res.writableEnded) {
      res.end();
    }
  }
}
