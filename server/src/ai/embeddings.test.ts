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

import { createGeminiEmbeddingClient } from './embeddings';

function makeVector(seed: number, dims = 768): number[] {
  return Array.from({ length: dims }, (_, i) => (i === seed % dims ? 1 : 0));
}

describe('createGeminiEmbeddingClient', () => {
  beforeEach(() => {
    embedContentMock.mockReset();
  });

  it('batches texts in slices of 50 and passes taskType + outputDimensionality', async () => {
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
    expect(embedContentMock).toHaveBeenCalledTimes(2);
    expect(embedContentMock.mock.calls[0][0]).toEqual({
      model: 'gemini-embedding-001',
      contents: inputs.slice(0, 50),
      config: {
        taskType: 'RETRIEVAL_DOCUMENT',
        outputDimensionality: 768,
      },
    });
    expect(embedContentMock.mock.calls[1][0].contents).toHaveLength(15);
  });

  it('retries once on transient 429 error and throws immediately on 400 invalid key', async () => {
    embedContentMock
      .mockRejectedValueOnce({ status: 429, message: 'RESOURCE_EXHAUSTED' })
      .mockResolvedValueOnce({
        embeddings: [{ values: makeVector(0) }],
      });

    const client = createGeminiEmbeddingClient({
      apiKey: 'test-key',
      model: 'gemini-embedding-001',
      dimensions: 768,
    });

    const ok = await client.embed(['retry me'], 'RETRIEVAL_QUERY');
    expect(ok).toHaveLength(1);
    expect(embedContentMock).toHaveBeenCalledTimes(2);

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
