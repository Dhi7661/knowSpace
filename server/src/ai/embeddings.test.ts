import { beforeEach, describe, expect, it, vi } from 'vitest';

const { embedContentMock } = vi.hoisted(() => ({
  embedContentMock: vi.fn(),
}));

vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn(() => ({
    models: {
      embedContent: embedContentMock,
    },
  })),
}));

import { createGeminiEmbeddingClient, parseRetryDelayMs } from './embeddings';

function makeVector(seed: number, dims = 768): number[] {
  return Array.from({ length: dims }, (_, i) => (i === seed % dims ? 1 : 0));
}

describe('createGeminiEmbeddingClient', () => {
  beforeEach(() => {
    embedContentMock.mockReset();
  });

  it('batches texts in slices of 25 and passes taskType + outputDimensionality', async () => {
    embedContentMock.mockImplementation(async ({ contents }: { contents: string[] }) => ({
      embeddings: contents.map((_, idx) => ({ values: makeVector(idx) })),
    }));

    const client = createGeminiEmbeddingClient({
      apiKey: 'test-key',
      model: 'gemini-embedding-001',
      dimensions: 768,
    });

    const inputs = Array.from({ length: 65 }, (_, i) => `chunk ${i}`);
    const vectors = await client.embed(inputs, 'RETRIEVAL_DOCUMENT');

    expect(vectors).toHaveLength(65);
    expect(embedContentMock).toHaveBeenCalledTimes(3);
    expect(embedContentMock.mock.calls[0][0]).toEqual({
      model: 'gemini-embedding-001',
      contents: inputs.slice(0, 25),
      config: {
        taskType: 'RETRIEVAL_DOCUMENT',
        outputDimensionality: 768,
      },
    });
    expect(embedContentMock.mock.calls[1][0].contents).toHaveLength(25);
    expect(embedContentMock.mock.calls[2][0].contents).toHaveLength(15);
  });

  it('waits retryDelay on 429 rate-limit, uses fallback delays, and fails fast on 400 or limit: 0', async () => {
    const sleepCalls: number[] = [];
    embedContentMock
      .mockRejectedValueOnce({
        status: 429,
        message: 'Quota exceeded. Please retry in 24.2s. "retryDelay":"25s"',
      })
      .mockRejectedValueOnce({ status: 429, message: 'RESOURCE_EXHAUSTED' })
      .mockResolvedValueOnce({
        embeddings: [{ values: makeVector(0) }],
      });

    const client = createGeminiEmbeddingClient(
      {
        apiKey: 'test-key',
        model: 'gemini-embedding-001',
        dimensions: 768,
      },
      {
        sleepFn: async (ms) => {
          sleepCalls.push(ms);
        },
      }
    );

    const ok = await client.embed(['retry me'], 'RETRIEVAL_QUERY');
    expect(ok).toHaveLength(1);
    expect(embedContentMock).toHaveBeenCalledTimes(3);
    expect(sleepCalls).toEqual([26_000, 30_000]);

    embedContentMock.mockReset();
    embedContentMock.mockRejectedValueOnce({
      status: 429,
      message: 'Quota exceeded for metric: embed_content, limit: 0',
    });
    await expect(client.embed(['zero quota'], 'RETRIEVAL_DOCUMENT')).rejects.toMatchObject({
      status: 429,
    });
    expect(embedContentMock).toHaveBeenCalledTimes(1);

    embedContentMock.mockReset();
    embedContentMock.mockRejectedValueOnce({
      status: 400,
      message: 'API key not valid. Please pass a valid API key.',
    });

    await expect(client.embed(['bad key'], 'RETRIEVAL_DOCUMENT')).rejects.toMatchObject({
      status: 400,
    });
    expect(embedContentMock).toHaveBeenCalledTimes(1);
  });

  it('parses Google retryDelay formats safely', () => {
    expect(parseRetryDelayMs({ message: '{"retryDelay":"42s"}' })).toBe(43_000);
    expect(parseRetryDelayMs({ message: 'Please retry in 18.4s.' })).toBe(19_400);
    expect(parseRetryDelayMs({ message: 'Please retry in 120s.' })).toBe(65_000);
    expect(parseRetryDelayMs({ message: 'generic error' })).toBeNull();
  });

  it('throws on dimension mismatch', async () => {
    embedContentMock.mockResolvedValueOnce({
      embeddings: [{ values: [0.1, 0.2] }],
    });

    const client = createGeminiEmbeddingClient({
      apiKey: 'test-key',
      model: 'gemini-embedding-001',
      dimensions: 768,
    });

    await expect(client.embed(['short vec'], 'RETRIEVAL_DOCUMENT')).rejects.toThrow(
      'Embedding dimension mismatch: expected 768, received 2.'
    );
  });
});
