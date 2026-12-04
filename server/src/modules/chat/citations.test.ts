import { describe, expect, it } from 'vitest';
import { extractValidCitations } from './citations';
import { buildRetrievalQuery } from './retrieval';

describe('citations parser & retrieval query helper', () => {
  it('extracts valid deduplicated citations and drops hallucinated markers', () => {
    const longContent = 'A'.repeat(400);
    const sources = [
      { sourceNo: 1, chunkId: 'chunk-1', content: longContent },
      { sourceNo: 2, chunkId: 'chunk-2', content: 'Second chunk evidence.' },
    ];

    const parsed = extractValidCitations(
      'Claim one [1]. Repeated [1]. Hallucinated [5] and [0]. Claim two [2].',
      sources
    );

    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual({
      chunkId: 'chunk-1',
      sourceNo: 1,
      quotedText: longContent.slice(0, 300),
    });
    expect(parsed[1]).toEqual({
      chunkId: 'chunk-2',
      sourceNo: 2,
      quotedText: 'Second chunk evidence.',
    });
  });

  it('expands short follow-ups (< 6 words) with the previous user question', () => {
    expect(buildRetrievalQuery('Explain more please', 'What is database normalization?')).toBe(
      'What is database normalization?\nExplain more please'
    );
    expect(
      buildRetrievalQuery(
        'How does BCNF differ from third normal form in relational schemas?',
        'What is database normalization?'
      )
    ).toBe('How does BCNF differ from third normal form in relational schemas?');
  });
});
