import * as cheerio from 'cheerio';
import mammoth from 'mammoth';

export class IngestionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IngestionError';
  }
}

export interface ExtractedSection {
  pageNumber: number | null;
  locator: string;
  text: string;
}

export type ExtractionResult =
  | {
      kind: 'sections';
      pageCount: number | null;
      sections: ExtractedSection[];
    }
  | {
      kind: 'plain_text';
      pageCount: null;
      rawText: string;
    };

const MAX_PDF_PAGES = 300;
const MIN_PDF_TOTAL_CHARS = 50;

type PdfJsModule = {
  getDocument: (src: Record<string, unknown>) => {
    promise: Promise<{
      numPages: number;
      getPage: (n: number) => Promise<{
        getTextContent: () => Promise<{
          items: Array<{ str?: string; hasEOL?: boolean }>;
        }>;
      }>;
      cleanup?: () => Promise<void>;
      destroy?: () => Promise<void>;
    }>;
    destroy?: () => Promise<void>;
  };
};

function stripRepeatedHeadersAndFooters(pageTexts: string[]): string[] {
  if (pageTexts.length < 3) return pageTexts;

  const linePageCounts = new Map<string, number>();
  const pageLinesList = pageTexts.map((text) => {
    const lines = text.split('\n').map((l) => l.trim());
    const uniqueOnPage = new Set(lines.filter((l) => l.length > 0 && l.length <= 120));
    for (const line of uniqueOnPage) {
      linePageCounts.set(line, (linePageCounts.get(line) ?? 0) + 1);
    }
    return lines;
  });

  const threshold = Math.floor(pageTexts.length / 2);
  const repeatedLines = new Set<string>();
  for (const [line, count] of linePageCounts.entries()) {
    if (count > threshold) {
      repeatedLines.add(line);
    }
  }

  if (repeatedLines.size === 0) return pageTexts;

  return pageLinesList.map((lines) =>
    lines
      .filter((line) => !repeatedLines.has(line))
      .join('\n')
      .trim()
  );
}

export async function extractPdf(buffer: Buffer): Promise<ExtractionResult> {
  const pdfjs = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfJsModule;
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    verbosity: 0,
    useWorkerFetch: false,
    isEvalSupported: false,
  });
  let pdfDoc: Awaited<typeof loadingTask.promise> | undefined;

  try {
    pdfDoc = await loadingTask.promise;
  } catch {
    await loadingTask.destroy?.().catch(() => undefined);
    throw new IngestionError('Could not parse PDF file. It may be corrupted or encrypted.');
  }

  try {
    const numPages = pdfDoc.numPages;
    if (numPages > MAX_PDF_PAGES) {
      throw new IngestionError(`PDF exceeds the maximum limit of ${MAX_PDF_PAGES} pages.`);
    }

    const rawPageTexts: string[] = [];
    for (let pageNum = 1; pageNum <= numPages; pageNum += 1) {
      const page = await pdfDoc.getPage(pageNum);
      const content = await page.getTextContent();
      let pageText = '';
      for (const item of content.items) {
        const str = item.str ?? '';
        pageText += str;
        pageText += item.hasEOL ? '\n' : ' ';
      }
      const normalized = pageText
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .replace(/[ \t]{2,}/g, ' ')
        .trim();
      rawPageTexts.push(normalized);
    }

    const totalChars = rawPageTexts.reduce((sum, t) => sum + t.replace(/\s+/g, '').length, 0);
    if (totalChars < MIN_PDF_TOTAL_CHARS) {
      throw new IngestionError(
        "No selectable text found. Scanned PDFs need OCR, which this version doesn't support."
      );
    }

    const cleanedPages = stripRepeatedHeadersAndFooters(rawPageTexts);
    const sections: ExtractedSection[] = [];
    for (let i = 0; i < cleanedPages.length; i += 1) {
      const text = cleanedPages[i];
      if (text.trim().length > 0) {
        sections.push({
          pageNumber: i + 1,
          locator: `Page ${i + 1}`,
          text,
        });
      }
    }

    return {
      kind: 'sections',
      pageCount: numPages,
      sections,
    };
  } finally {
    await pdfDoc?.cleanup?.().catch(() => undefined);
    await pdfDoc?.destroy?.().catch(() => undefined);
    await loadingTask.destroy?.().catch(() => undefined);
  }
}

export async function extractDocx(buffer: Buffer): Promise<ExtractionResult> {
  let html = '';
  try {
    const result = await mammoth.convertToHtml({ buffer });
    html = result.value;
  } catch {
    throw new IngestionError('Could not read DOCX file. The archive may be corrupted.');
  }

  const $ = cheerio.load(html);
  const sections: ExtractedSection[] = [];
  let currentHeading = 'Introduction';
  let currentParts: string[] = [];

  const flushSection = () => {
    const text = currentParts.join('\n\n').trim();
    if (text.length > 0) {
      sections.push({
        pageNumber: null,
        locator: `Section: ${currentHeading}`,
        text,
      });
    }
    currentParts = [];
  };

  $('body')
    .children()
    .each((_idx, el) => {
      const tag = el.tagName?.toLowerCase() ?? '';
      const text = $(el).text().replace(/\s+/g, ' ').trim();
      if (!text) return;

      if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
        flushSection();
        currentHeading = text.slice(0, 120);
      } else {
        currentParts.push(text);
      }
    });

  flushSection();

  if (sections.length === 0) {
    throw new IngestionError('No selectable text found in DOCX file.');
  }

  return {
    kind: 'sections',
    pageCount: null,
    sections,
  };
}

function stripMarkdownMarkup(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`{1,3}([^`]+)`{1,3}/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractMarkdown(buffer: Buffer): ExtractionResult {
  const raw = buffer.toString('utf8').replace(/\r\n/g, '\n');
  const lines = raw.split('\n');
  const sections: ExtractedSection[] = [];
  let currentHeading = 'Introduction';
  let currentLines: string[] = [];

  const flushSection = () => {
    const cleaned = stripMarkdownMarkup(currentLines.join('\n'));
    if (cleaned.length > 0) {
      sections.push({
        pageNumber: null,
        locator: `Section: ${currentHeading}`,
        text: cleaned,
      });
    }
    currentLines = [];
  };

  for (const line of lines) {
    const headingMatch = line.match(/^#{1,6}\s+(.+?)\s*#*$/);
    if (headingMatch) {
      flushSection();
      currentHeading = stripMarkdownMarkup(headingMatch[1]).slice(0, 120) || 'Section';
    } else {
      currentLines.push(line);
    }
  }
  flushSection();

  if (sections.length === 0) {
    throw new IngestionError('Markdown file contains no extractable text.');
  }

  return {
    kind: 'sections',
    pageCount: null,
    sections,
  };
}

export function extractTxt(buffer: Buffer): ExtractionResult {
  const rawText = buffer.toString('utf8').replace(/\r\n/g, '\n');
  if (!rawText.trim()) {
    throw new IngestionError('Text file is empty.');
  }
  return {
    kind: 'plain_text',
    pageCount: null,
    rawText,
  };
}

export async function extractByMimeType(
  buffer: Buffer,
  mimeType: string,
  fileName: string
): Promise<ExtractionResult> {
  const lower = fileName.toLowerCase();
  if (mimeType === 'application/pdf' || lower.endsWith('.pdf')) {
    return extractPdf(buffer);
  }
  if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lower.endsWith('.docx')
  ) {
    return extractDocx(buffer);
  }
  if (mimeType === 'text/markdown' || lower.endsWith('.md')) {
    return extractMarkdown(buffer);
  }
  return extractTxt(buffer);
}

