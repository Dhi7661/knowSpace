import { apiFetch } from './client';
import { ApiError } from './types';

export type AnswerStyle = 'Simple' | 'Bullets' | 'Exam-ready';
export type AnswerLength = 'Short' | 'Medium' | 'Detailed';

export interface ApiChat {
  id: string;
  workspaceId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  _count?: {
    messages: number;
  };
}

export interface ApiChatCitation {
  id: string;
  sourceNo: number;
  chunkId: string;
  documentId: string;
  fileName: string;
  locator: string;
  pageNumber: number | null;
  quotedText: string;
}

export interface ApiChatMessage {
  id: string;
  chatId: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  status: 'COMPLETE' | 'STOPPED' | 'ERROR';
  modelName: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  feedback: number | null;
  createdAt: string;
  citations: ApiChatCitation[];
}

export interface SseSourceItem {
  index: number;
  documentId: string;
  fileName: string;
  locator: string;
  pageNumber: number | null;
  chunkId: string;
  excerpt: string;
}

export interface SseDonePayload {
  messageId: string;
  inputTokens: number | null;
  outputTokens: number | null;
  status: 'COMPLETE' | 'STOPPED';
}

export interface SseErrorPayload {
  code: string;
  message: string;
}

export async function listWorkspaceChats(workspaceId: string) {
  return apiFetch<{ chats: ApiChat[] }>(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/chats`
  );
}

export async function createWorkspaceChat(workspaceId: string, title?: string) {
  return apiFetch<{ chat: ApiChat }>(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/chats`,
    {
      method: 'POST',
      body: JSON.stringify(title ? { title } : {}),
    }
  );
}

export async function renameChat(chatId: string, title: string) {
  return apiFetch<{ chat: ApiChat }>(`/api/chats/${encodeURIComponent(chatId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ title }),
  });
}

export async function deleteChat(chatId: string) {
  return apiFetch<void>(`/api/chats/${encodeURIComponent(chatId)}`, {
    method: 'DELETE',
  });
}

export async function listChatMessages(chatId: string) {
  return apiFetch<{ messages: ApiChatMessage[] }>(
    `/api/chats/${encodeURIComponent(chatId)}/messages`
  );
}

export async function sendMessageFeedback(messageId: string, value: 1 | -1) {
  return apiFetch<{ message: { id: string; feedback: number | null } }>(
    `/api/messages/${encodeURIComponent(messageId)}/feedback`,
    {
      method: 'POST',
      body: JSON.stringify({ value }),
    }
  );
}

function parseSseBlock(
  rawBlock: string,
  handlers: {
    onSources?: (sources: SseSourceItem[]) => void;
    onToken?: (text: string) => void;
    onDone?: (payload: SseDonePayload) => void;
    onError?: (payload: SseErrorPayload) => void;
  }
) {
  const lines = rawBlock.split(/\r?\n/);
  let eventName = 'message';
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith('event:')) {
      eventName = line.slice('event:'.length).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice('data:'.length).trim());
    }
  }

  if (dataLines.length === 0) return;
  const rawData = dataLines.join('\n');

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawData);
  } catch {
    return;
  }

  if (eventName === 'sources' && parsed && typeof parsed === 'object') {
    const sources = (parsed as { sources?: SseSourceItem[] }).sources ?? [];
    handlers.onSources?.(sources);
  } else if (eventName === 'token' && parsed && typeof parsed === 'object') {
    const text = (parsed as { text?: string }).text;
    if (typeof text === 'string') {
      handlers.onToken?.(text);
    }
  } else if (eventName === 'done' && parsed && typeof parsed === 'object') {
    handlers.onDone?.(parsed as SseDonePayload);
  } else if (eventName === 'error' && parsed && typeof parsed === 'object') {
    handlers.onError?.(parsed as SseErrorPayload);
  }
}

export async function streamChatMessage(params: {
  chatId: string;
  content?: string;
  style: AnswerStyle;
  length: AnswerLength;
  regenerate?: boolean;
  documentIds?: string[];
  signal?: AbortSignal;
  onSources?: (sources: SseSourceItem[]) => void;
  onToken?: (text: string) => void;
  onDone?: (payload: SseDonePayload) => void;
  onError?: (payload: SseErrorPayload) => void;
}): Promise<void> {
  const response = await fetch(
    `/api/chats/${encodeURIComponent(params.chatId)}/messages`,
    {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'KnowSpace',
      },
      body: JSON.stringify({
        ...(params.content !== undefined ? { content: params.content } : {}),
        style: params.style,
        length: params.length,
        ...(params.regenerate ? { regenerate: true } : {}),
        ...(params.documentIds && params.documentIds.length > 0
          ? { documentIds: params.documentIds }
          : {}),
      }),
      signal: params.signal,
    }
  );

  if (!response.ok) {
    let code = 'REQUEST_FAILED';
    let message = `Request failed (${response.status})`;
    try {
      const json = (await response.json()) as {
        error?: { code?: string; message?: string };
      };
      if (json.error?.code) code = json.error.code;
      if (json.error?.message) message = json.error.message;
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(response.status, code, message);
  }

  if (!response.body) {
    throw new ApiError(500, 'STREAM_UNSUPPORTED', 'Streaming response unavailable.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() ?? '';

    for (const block of parts) {
      if (block.trim().length > 0) {
        parseSseBlock(block, params);
      }
    }
  }

  buffer += decoder.decode();
  if (buffer.trim().length > 0) {
    for (const block of buffer.split(/\r?\n\r?\n/)) {
      if (block.trim().length > 0) {
        parseSseBlock(block, params);
      }
    }
  }
}
