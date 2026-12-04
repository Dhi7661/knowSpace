import { describe, expect, it } from 'vitest';
import {
  buildDocumentChunks,
  CHUNK_OVERLAP_CHARS,
  MAX_CHUNKS_PER_DOC,
  MIN_CHUNK_CHARS,
  TARGET_CHUNK_CHARS,
} from './chunker';
import { IngestionError } from './extractors';

describe('chunker', () => {
  it('never crosses page or section boundaries', () => {
    const chunks = buildDocumentChunks({
      kind: 'sections',
      pageCount: 2,
      sections: [
        {
          pageNumber: 1,
          locator: 'Page 1',
          text: 'Page one explains primary keys and entity integrity in relational databases.',
        },
        {
          pageNumber: 2,
          locator: 'Page 2',
          text: 'Page two explains foreign keys and referential integrity across tables.',
        },
      ],
    });

    expect(chunks).toHaveLength(2);
    expect(chunks[0].locator).toBe('Page 1');
    expect(chunks[0].pageNumber).toBe(1);
    expect(chunks[0].content).not.toContain('Page two');
    expect(chunks[1].locator).toBe('Page 2');
    expect(chunks[1].pageNumber).toBe(2);
    expect(chunks[1].content).not.toContain('Page one');
  });

  it('preserves overlap across chunks in a long section and respects target size', () => {
    const sentence =
      'Database normalization reduces data redundancy and improves data integrity across tables. ';
    const longText = sentence.repeat(25); // ~2225 chars

    const chunks = buildDocumentChunks({
      kind: 'sections',
      pageCount: null,
      sections: [
        {
          pageNumber: null,
          locator: 'Section: Normalization',
          text: longText,
        },
      ],
    });

    expect(chunks.length).toBeGreaterThanOrEqual(3);
    for (const c of chunks) {
      expect(c.content.length).toBeLessThanOrEqual(TARGET_CHUNK_CHARS);
      expect(c.content.length).toBeGreaterThanOrEqual(MIN_CHUNK_CHARS);
      expect(c.locator).toBe('Section: Normalization');
    }

    // Tail of chunk 0 should overlap with start of chunk 1
    const tail = chunks[0].content.slice(-Math.floor(CHUNK_OVERLAP_CHARS / 2));
    const tailWords = tail.trim().split(/\s+/).slice(-4).join(' ');
    expect(chunks[1].content).toContain(tailWords);
  });

  it('drops chunks shorter than 40 characters', () => {
    const chunks = buildDocumentChunks({
      kind: 'sections',
      pageCount: 2,
      sections: [
        { pageNumber: 1, locator: 'Page 1', text: '12' },
        {
          pageNumber: 2,
          locator: 'Page 2',
          text: 'This section has well over forty characters of real readable content.',
        },
      ],
    });

    expect(chunks).toHaveLength(1);
    expect(chunks[0].locator).toBe('Page 2');
    expect(chunks[0].chunkIndex).toBe(0);
  });

  it('builds Lines a-b locators for plain text files', () => {
    const lines = Array.from({ length: 30 }, (_, i) =>
      `Line ${i + 1}: KnowSpace indexes plain text with line range locators for citations.`
    ).join('\n');

    const chunks = buildDocumentChunks({
      kind: 'plain_text',
      pageCount: null,
      rawText: lines,
    });

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0].locator).toMatch(/^Lines 1–\d+$/);
    expect(chunks[0].pageNumber).toBeNull();
  });

  it('throws when chunks exceed MAX_CHUNKS_PER_DOC', () => {
    const sections = Array.from({ length: MAX_CHUNKS_PER_DOC + 1 }, (_, i) => ({
      pageNumber: i + 1,
      locator: `Page ${i + 1}`,
      text: 'This page contains enough characters to create at least one valid chunk.',
    }));

    expect(() =>
      buildDocumentChunks({
        kind: 'sections',
        pageCount: sections.length,
        sections,
      })
    ).toThrowError(IngestionError);
  });

  it('strips NUL bytes so PostgreSQL UTF-8 inserts never fail', () => {
    const chunks = buildDocumentChunks({
      kind: 'sections',
      pageCount: 1,
      sections: [
        {
          pageNumber: 1,
          locator: 'Page 1',
          text: 'Hello\u0000 world with NUL\u0000 bytes stripped safely before database insertion.',
        },
      ],
    });

    expect(chunks).toHaveLength(1);
    expect(chunks[0].content).not.toContain('\u0000');
    expect(chunks[0].content).toContain('Hello world');
  });
});

