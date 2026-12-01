import crypto from 'node:crypto';
import path from 'node:path';
import { AppError } from '../../lib/errors';

export type AllowedExtension = '.pdf' | '.docx' | '.txt' | '.md';

const ALLOWED_MIME_BY_EXT: Record<AllowedExtension, string[]> = {
  '.pdf': ['application/pdf'],
  '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  '.txt': ['text/plain'],
  '.md': ['text/markdown', 'text/plain', 'text/x-markdown'],
};

const CANONICAL_MIME_BY_EXT: Record<AllowedExtension, string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
};

function hasPdfMagicBytes(buffer: Buffer): boolean {
  return buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

function hasZipMagicBytes(buffer: Buffer): boolean {
  if (buffer.length < 4) return false;
  // ZIP local file header, empty archive, or spanned archive
  return (
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    ((buffer[2] === 0x03 && buffer[3] === 0x04) ||
      (buffer[2] === 0x05 && buffer[3] === 0x06) ||
      (buffer[2] === 0x07 && buffer[3] === 0x08))
  );
}

function isLikelyPlainText(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, Math.min(buffer.length, 8192));
  for (let i = 0; i < sample.length; i += 1) {
    if (sample[i] === 0x00) {
      return false;
    }
  }
  return true;
}

export interface ValidatedUpload {
  extension: AllowedExtension;
  mimeType: string;
  sha256: string;
  fileSize: number;
}

export function validateUploadFile(
  file: { originalname: string; mimetype: string; buffer: Buffer },
  maxUploadMb: number
): ValidatedUpload {
  const maxBytes = maxUploadMb * 1024 * 1024;
  if (!file.buffer || file.buffer.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Uploaded file is empty.');
  }
  if (file.buffer.length > maxBytes) {
    throw new AppError(
      413,
      'PAYLOAD_TOO_LARGE',
      `File exceeds the ${maxUploadMb} MB size limit.`
    );
  }

  const ext = path.extname(file.originalname).toLowerCase() as AllowedExtension;
  const allowedMimes = ALLOWED_MIME_BY_EXT[ext];
  if (!allowedMimes) {
    throw new AppError(
      415,
      'UNSUPPORTED_FILE_TYPE',
      'Unsupported file type. Allowed formats: PDF, DOCX, TXT, and MD.'
    );
  }

  const normalizedMime = file.mimetype.split(';')[0].trim().toLowerCase();
  if (!allowedMimes.includes(normalizedMime) && normalizedMime !== 'application/octet-stream') {
    throw new AppError(
      415,
      'UNSUPPORTED_FILE_TYPE',
      `MIME type "${normalizedMime}" does not match ${ext} extension.`
    );
  }

  if (ext === '.pdf' && !hasPdfMagicBytes(file.buffer)) {
    throw new AppError(
      415,
      'UNSUPPORTED_FILE_TYPE',
      'File content does not match PDF format.'
    );
  }

  if (ext === '.docx' && !hasZipMagicBytes(file.buffer)) {
    throw new AppError(
      415,
      'UNSUPPORTED_FILE_TYPE',
      'File content does not match DOCX format.'
    );
  }

  if ((ext === '.txt' || ext === '.md') && !isLikelyPlainText(file.buffer)) {
    throw new AppError(
      415,
      'UNSUPPORTED_FILE_TYPE',
      'Binary content is not allowed in text or Markdown files.'
    );
  }

  const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');

  return {
    extension: ext,
    mimeType: CANONICAL_MIME_BY_EXT[ext],
    sha256,
    fileSize: file.buffer.length,
  };
}
