import { GoogleGenAI } from '@google/genai';

export type EmbeddingTaskType = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

export interface EmbeddingClient {
  embed(texts: string[], taskType: EmbeddingTaskType): Promise<number[][]>;
}

const EMBED_BATCH_SIZE = 25;
const MAX_RETRY_ATTEMPTS = 5;
const DEFAULT_RATE_LIMIT_DELAYS_MS = [15_000, 30_000, 45_000, 60_000];
const MAX_RETRY_DELAY_MS = 65_000;

export interface EmbeddingRetryOptions {
  sleepFn?: (ms: number) => Promise<void>;
  rateLimitDelaysMs?: number[];
  transientBaseDelayMs?: number;
}

function isRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { status?: number; code?: number; message?: string };
  const msg = (record.message ?? '').toLowerCase();
  if (msg.includes('limit: 0')) return false;
  const status = record.status ?? record.code;
  return (
    status === 429 ||
    msg.includes('429') ||
    msg.includes('rate limit') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota exceeded')
  );
}

function isRetryableError(err: unknown): boolean {
  if (isRateLimitError(err)) return true;
  if (!err || typeof err !== 'object') return false;
  const record = err as { status?: number; code?: number; message?: string };
  const status = record.status ?? record.code;
  if (typeof status === 'number' && status >= 500) {
    return true;
  }
  const msg = (record.message ?? '').toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('timeout') ||
    msg.includes('econnreset')
  );
}

export function parseRetryDelayMs(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const msg = (err as { message?: unknown }).message;
  if (typeof msg !== 'string' || !msg) return null;

  const jsonMatch = msg.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  const textMatch = msg.match(/retry\s+in\s+(\d+(?:\.\d+)?)s/i);
  const rawSeconds = jsonMatch?.[1] ?? textMatch?.[1];
  if (!rawSeconds) return null;

  const parsedSeconds = Number.parseFloat(rawSeconds);
  if (!Number.isFinite(parsedSeconds) || parsedSeconds <= 0) return null;

  // Add a 1s buffer so we retry right after the quota window resets.
  return Math.min(MAX_RETRY_DELAY_MS, Math.max(1000, Math.ceil(parsedSeconds * 1000) + 1000));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createGeminiEmbeddingClient(
  config: {
    apiKey: string;
    model: string;
    dimensions: number;
  },
  retryOptions?: EmbeddingRetryOptions
): EmbeddingClient {
  const ai = new GoogleGenAI({ apiKey: config.apiKey });
  const sleepFn = retryOptions?.sleepFn ?? sleep;
  const rateLimitDelaysMs = retryOptions?.rateLimitDelaysMs ?? DEFAULT_RATE_LIMIT_DELAYS_MS;
  const transientBaseDelayMs = retryOptions?.transientBaseDelayMs ?? 500;

  async function embedBatchWithRetry(
    batch: string[],
    taskType: EmbeddingTaskType
  ): Promise<number[][]> {
    let lastErr: unknown;
    for (let attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt += 1) {
      try {
        const res = await ai.models.embedContent({
          model: config.model,
          contents: batch,
          config: {
            taskType,
            outputDimensionality: config.dimensions,
          },
        });

        const vectors = res.embeddings?.map((e) => e.values ?? []) ?? [];
        if (vectors.length !== batch.length) {
          throw new Error(
            `Embedding count mismatch: expected ${batch.length}, received ${vectors.length}.`
          );
        }
        for (const v of vectors) {
          if (v.length !== config.dimensions) {
            throw new Error(
              `Embedding dimension mismatch: expected ${config.dimensions}, received ${v.length}.`
            );
          }
        }
        return vectors;
      } catch (err) {
        lastErr = err;
        if (attempt < MAX_RETRY_ATTEMPTS && isRetryableError(err)) {
          let delayMs: number;
          if (isRateLimitError(err)) {
            const suggested = parseRetryDelayMs(err);
            const fallback =
              rateLimitDelaysMs[Math.min(attempt - 1, rateLimitDelaysMs.length - 1)] ?? 60_000;
            delayMs = suggested ?? fallback;
          } else {
            delayMs = transientBaseDelayMs * Math.pow(2, attempt - 1);
          }
          await sleepFn(delayMs);
          continue;
        }
        throw err;
      }
    }
    throw lastErr;
  }

  return {
    async embed(texts: string[], taskType: EmbeddingTaskType): Promise<number[][]> {
      if (texts.length === 0) return [];
      const allVectors: number[][] = [];
      for (let i = 0; i < texts.length; i += EMBED_BATCH_SIZE) {
        const batch = texts.slice(i, i + EMBED_BATCH_SIZE);
        const vectors = await embedBatchWithRetry(batch, taskType);
        allVectors.push(...vectors);
      }
      return allVectors;
    },
  };
}

