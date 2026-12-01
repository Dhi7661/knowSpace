import { describe, expect, it } from 'vitest';
import { AppError } from '../../lib/errors';
import { validateUploadFile } from './validator';

describe('validateUploadFile', () => {
  it('accepts valid PDF, DOCX, TXT, and MD files', () => {
    const pdf = validateUploadFile(
      {
        originalname: 'notes.pdf',
        mimetype: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n'),
      },
      10
    );
    expect(pdf.extension).toBe('.pdf');
    expect(pdf.mimeType).toBe('application/pdf');
    expect(pdf.sha256).toHaveLength(64);

    const docx = validateUploadFile(
      {
        originalname: 'report.docx',
        mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]),
      },
      10
    );
    expect(docx.extension).toBe('.docx');

    const txt = validateUploadFile(
      {
        originalname: 'readme.txt',
        mimetype: 'text/plain',
        buffer: Buffer.from('Hello KnowSpace'),
      },
      10
    );
    expect(txt.extension).toBe('.txt');

    const md = validateUploadFile(
      {
        originalname: 'notes.md',
        mimetype: 'text/markdown',
        buffer: Buffer.from('# Heading\nBody'),
      },
      10
    );
    expect(md.extension).toBe('.md');
  });

  it('rejects .exe files', () => {
    expect(() =>
      validateUploadFile(
        {
          originalname: 'malware.exe',
          mimetype: 'application/x-msdownload',
          buffer: Buffer.from('MZ...'),
        },
        10
      )
    ).toThrowError(AppError);
  });

  it('rejects a text file renamed to .pdf (magic byte check)', () => {
    try {
      validateUploadFile(
        {
          originalname: 'fake.pdf',
          mimetype: 'application/pdf',
          buffer: Buffer.from('This is plain text, not a PDF'),
        },
        10
      );
      expect.unreachable('Expected validation error');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).status).toBe(415);
    }
  });

  it('rejects binary content renamed to .txt', () => {
    try {
      validateUploadFile(
        {
          originalname: 'binary.txt',
          mimetype: 'text/plain',
          buffer: Buffer.from([0x4d, 0x5a, 0x00, 0x01, 0x02]),
        },
        10
      );
      expect.unreachable('Expected validation error');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).status).toBe(415);
    }
  });

  it('rejects empty files and files exceeding size limit', () => {
    expect(() =>
      validateUploadFile(
        {
          originalname: 'empty.txt',
          mimetype: 'text/plain',
          buffer: Buffer.alloc(0),
        },
        10
      )
    ).toThrowError(AppError);

    try {
      validateUploadFile(
        {
          originalname: 'huge.txt',
          mimetype: 'text/plain',
          buffer: Buffer.alloc(2 * 1024 * 1024, 65),
        },
        1
      );
      expect.unreachable('Expected size error');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).status).toBe(413);
    }
  });
});
