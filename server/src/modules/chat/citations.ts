export interface CitationSource {
  sourceNo: number;
  chunkId: string;
  content: string;
}

export interface ParsedCitation {
  chunkId: string;
  sourceNo: number;
  quotedText: string;
}

const CITATION_MARKER_REGEX = /\[(\d+)\]/g;

export function extractValidCitations(
  answerText: string,
  sources: CitationSource[]
): ParsedCitation[] {
  const bySourceNo = new Map<number, CitationSource>();
  for (const src of sources) {
    bySourceNo.set(src.sourceNo, src);
  }

  const seenSourceNos = new Set<number>();
  const citations: ParsedCitation[] = [];

  for (const match of answerText.matchAll(CITATION_MARKER_REGEX)) {
    const sourceNo = Number.parseInt(match[1], 10);
    if (seenSourceNos.has(sourceNo)) continue;
    const src = bySourceNo.get(sourceNo);
    if (!src) continue;

    seenSourceNos.add(sourceNo);
    citations.push({
      chunkId: src.chunkId,
      sourceNo,
      quotedText: src.content.slice(0, 300),
    });
  }

  return citations;
}
