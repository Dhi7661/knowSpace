import { describe, expect, it } from 'vitest';
import { buildDocumentChunks } from './chunker';
import { extractMarkdown, extractPdf, extractTxt, IngestionError } from './extractors';

function buildRealPdfBuffer(pages: string[]): Buffer {
  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: Font
  const pageObjStart = 4;
  const kidsRefs = pages.map((_, i) => `${pageObjStart + i * 2} 0 R`).join(' ');

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${kidsRefs}] /Count ${pages.length} >>\nendobj\n`);
  objects.push(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`);

  for (let i = 0; i < pages.length; i += 1) {
    const pageObjId = pageObjStart + i * 2;
    const contentObjId = pageObjId + 1;
    const lines = pages[i].split('\n');
    const ops = lines
      .map((line, idx) => {
        const escaped = line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
        const y = 740 - idx * 18;
        return `BT /F1 12 Tf 50 ${y} Td (${escaped}) Tj ET`;
      })
      .join('\n');

    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentObjId} 0 R /Resources << /Font << /F1 3 0 R >> >> >>\nendobj\n`
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${Buffer.byteLength(ops, 'utf8')} >>\nstream\n${ops}\nendstream\nendobj\n`
    );
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return Buffer.from(pdf, 'utf8');
}

describe('extractors', () => {
  it('extracts PDF #1 (single-page PDF) with Page 1 locator', async () => {
    const pdf1 = buildRealPdfBuffer([
      'Relational Databases\nA primary key uniquely identifies each row in a table and cannot be null.',
    ]);

    const res = await extractPdf(pdf1);
    expect(res.kind).toBe('sections');
    expect(res.pageCount).toBe(1);
    if (res.kind === 'sections') {
      expect(res.sections[0].locator).toBe('Page 1');
      expect(res.sections[0].text).toContain('primary key uniquely identifies');
    }
  });

  it('extracts PDF #2 (multi-page PDF) and removes repeated running headers', async () => {
    const pdf2 = buildRealPdfBuffer([
      'CS101 Lecture Notes\nPage 1 discusses B-Tree indexing and balanced search structures in storage engines.',
      'CS101 Lecture Notes\nPage 2 covers hash indexes and equality lookups with O(1) expected cost.',
      'CS101 Lecture Notes\nPage 3 explains pgvector HNSW approximate nearest neighbor indexes.',
    ]);

    const res = await extractPdf(pdf2);
    expect(res.kind).toBe('sections');
    expect(res.pageCount).toBe(3);
    if (res.kind === 'sections') {
      expect(res.sections.map((s) => s.locator)).toEqual(['Page 1', 'Page 2', 'Page 3']);
      for (const s of res.sections) {
        expect(s.text).not.toContain('CS101 Lecture Notes');
      }
      expect(res.sections[2].text).toContain('pgvector HNSW');
    }
  });

  it('rejects PDF #3 (scanned/empty text PDF) with clear OCR message', async () => {
    const pdf3 = buildRealPdfBuffer(['   ', '1']);
    await expect(extractPdf(pdf3)).rejects.toThrowError(
      "No selectable text found. Scanned PDFs need OCR, which this version doesn't support."
    );
  });

  it('extracts Markdown sections with stripped markup and Introduction fallback', () => {
    const md = Buffer.from(
      'Introductory paragraph with **bold** text.\n\n## Architecture\n- Express API uses `pgvector` for search.\n'
    );
    const res = extractMarkdown(md);
    expect(res.kind).toBe('sections');
    if (res.kind === 'sections') {
      expect(res.sections).toHaveLength(2);
      expect(res.sections[0].locator).toBe('Section: Introduction');
      expect(res.sections[0].text).toBe('Introductory paragraph with bold text.');
      expect(res.sections[1].locator).toBe('Section: Architecture');
      expect(res.sections[1].text).toContain('Express API uses pgvector for search.');
    }
  });

  it('extracts TXT and produces valid chunks with line locators', () => {
    const txt = Buffer.from(
      'First line of plain text notes.\nSecond line with enough characters to exceed the minimum chunk threshold.\n'
    );
    const extraction = extractTxt(txt);
    const chunks = buildDocumentChunks(extraction);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].locator).toBe('Lines 1–2');
  });

  it('fails gracefully on invalid PDF bytes', async () => {
    await expect(extractPdf(Buffer.from('%PDF-corrupted-bytes'))).rejects.toBeInstanceOf(
      IngestionError
    );
  });
});

