import { GoogleGenAI } from '@google/genai';

export type EmbeddingTaskType = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

export interface EmbeddingClient {
  embed(texts: string[], taskType: EmbeddingTaskType): Promise<number[][]>;
}

const EMBED_BATCH_SIZE = 50;
const MAX_RETRY_ATTEMPTS = 4;

function isRetryableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { status?: number; code?: number; message?: string };
  const status = record.status ?? record.code;
  if (typeof status === 'number' && (status === 429 || status >= 500)) {
    return true;
  }
  const msg = (record.message ?? '').toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('rate limit') ||
    msg.includes('resource_exhausted') ||
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('timeout') ||
    msg.includes('econnreset')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createGeminiEmbeddingClient(config: {
  apiKey: string;
  model: string;
  dimensions: number;
}): EmbeddingClient {
  const ai = new GoogleGenAI({ apiKey: config.apiKey });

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
          const delayMs = 500 * Math.pow(2, attempt - 1);
          await sleep(delayMs);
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

