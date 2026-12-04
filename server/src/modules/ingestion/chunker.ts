import { ExtractionResult, IngestionError } from './extractors';

export const TARGET_CHUNK_CHARS = 800;
export const CHUNK_OVERLAP_CHARS = 120;
export const MIN_CHUNK_CHARS = 40;
export const MAX_CHUNKS_PER_DOC = 1500;

export interface ChunkRecord {
  chunkIndex: number;
  pageNumber: number | null;
  locator: string;
  content: string;
  tokenCount: number;
}

function findSplitEnd(text: string, start: number, targetSize: number): number {
  const maxEnd = Math.min(text.length, start + targetSize);
  if (maxEnd >= text.length) return text.length;

  const minBreak = Math.min(maxEnd, start + Math.floor(targetSize * 0.4));
  const slice = text.slice(start, maxEnd);

  // 1. Prefer paragraph break
  const paraIdx = slice.lastIndexOf('\n\n');
  if (paraIdx !== -1 && start + paraIdx >= minBreak) {
    return start + paraIdx;
  }

  // 2. Prefer sentence end
  let bestSentenceEnd = -1;
  const sentenceRe = /[.!?]\s+/g;
  let m: RegExpExecArray | null;
  while ((m = sentenceRe.exec(slice)) !== null) {
    const candidate = start + m.index + 1;
    if (candidate >= minBreak) {
      bestSentenceEnd = candidate;
    }
  }
  if (bestSentenceEnd !== -1) {
    return bestSentenceEnd;
  }

  // 3. Prefer whitespace boundary (never split mid-word if avoidable)
  for (let i = slice.length - 1; i >= minBreak - start; i -= 1) {
    if (/\s/.test(slice[i])) {
      return start + i;
    }
  }

  // Fallback for unbroken tokens longer than targetSize
  return maxEnd;
}

function snapToWordBoundary(text: string, pos: number, limit: number): number {
  let cursor = pos;
  if (cursor > 0 && cursor < limit && !/\s/.test(text[cursor - 1]) && !/\s/.test(text[cursor])) {
    while (cursor < limit && !/\s/.test(text[cursor])) {
      cursor += 1;
    }
  }
  while (cursor < limit && /\s/.test(text[cursor])) {
    cursor += 1;
  }
  return cursor;
}

export function splitSectionText(
  rawText: string,
  targetSize = TARGET_CHUNK_CHARS,
  overlap = CHUNK_OVERLAP_CHARS
): string[] {
  const text = rawText.replace(/\u0000/g, '').trim();
  if (!text) return [];
  if (text.length <= targetSize) {
    return text.length >= MIN_CHUNK_CHARS ? [text] : [];
  }

  const pieces: string[] = [];
  let start = 0;

  while (start < text.length) {
    const end = findSplitEnd(text, start, targetSize);
    const piece = text.slice(start, end).trim();
    if (piece.length >= MIN_CHUNK_CHARS) {
      pieces.push(piece);
    }

    if (end >= text.length) break;

    const rawNext = Math.max(start + 1, end - overlap);
    const snapped = snapToWordBoundary(text, rawNext, end);
    start = snapped < end ? snapped : end;
    while (start < text.length && /\s/.test(text[start])) {
      start += 1;
    }
  }

  return pieces;
}

export function chunkPlainTextWithLineLocators(
  rawText: string,
  targetSize = TARGET_CHUNK_CHARS,
  overlap = CHUNK_OVERLAP_CHARS
): Array<{ locator: string; content: string }> {
  const lines = rawText.replace(/\u0000/g, '').split('\n');
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
    lines.pop();
  }
  const results: Array<{ locator: string; content: string }> = [];

  let i = 0;
  while (i < lines.length) {
    while (i < lines.length && lines[i].trim() === '') {
      i += 1;
    }
    if (i >= lines.length) break;

    const startLineIdx = i;
    let endLineIdx = i;
    let buf = lines[i];

    // If a single line exceeds targetSize, split it on that line
    if (buf.length > targetSize) {
      const linePieces = splitSectionText(buf, targetSize, overlap);
      for (const content of linePieces) {
        results.push({
          locator: `Lines ${startLineIdx + 1}–${startLineIdx + 1}`,
          content,
        });
      }
      i += 1;
      continue;
    }

    while (endLineIdx + 1 < lines.length) {
      const nextLine = lines[endLineIdx + 1];
      if (buf.length + 1 + nextLine.length > targetSize) {
        break;
      }
      endLineIdx += 1;
      buf += `\n${nextLine}`;
    }

    const content = buf.trim();
    if (content.length >= MIN_CHUNK_CHARS) {
      results.push({
        locator: `Lines ${startLineIdx + 1}–${endLineIdx + 1}`,
        content,
      });
    }

    if (endLineIdx >= lines.length - 1) break;

    // Step backward from endLineIdx to preserve ~overlap characters while making forward progress
    let overlapChars = 0;
    let nextStart = endLineIdx + 1;
    while (nextStart - 1 > startLineIdx && overlapChars < overlap) {
      nextStart -= 1;
      overlapChars += lines[nextStart].length + 1;
    }
    i = Math.max(startLineIdx + 1, nextStart);
  }

  return results;
}

export function buildDocumentChunks(extraction: ExtractionResult): ChunkRecord[] {
  const chunks: ChunkRecord[] = [];

  if (extraction.kind === 'plain_text') {
    const txtChunks = chunkPlainTextWithLineLocators(extraction.rawText);
    for (const item of txtChunks) {
      chunks.push({
        chunkIndex: chunks.length,
        pageNumber: null,
        locator: item.locator,
        content: item.content,
        tokenCount: Math.max(1, Math.ceil(item.content.length / 4)),
      });
    }
  } else {
    for (const section of extraction.sections) {
      const pieces = splitSectionText(section.text);
      for (const content of pieces) {
        chunks.push({
          chunkIndex: chunks.length,
          pageNumber: section.pageNumber,
          locator: section.locator,
          content,
          tokenCount: Math.max(1, Math.ceil(content.length / 4)),
        });
      }
    }
  }

  if (chunks.length === 0) {
    throw new IngestionError(
      'Document contains too little selectable text to index (minimum 40 characters).'
    );
  }

  if (chunks.length > MAX_CHUNKS_PER_DOC) {
    throw new IngestionError(
      `Document exceeds the maximum limit of ${MAX_CHUNKS_PER_DOC} chunks.`
    );
  }

  return chunks;
}

