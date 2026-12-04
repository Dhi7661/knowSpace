import crypto from 'node:crypto';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

export interface StorageAdapter {
  save(buffer: Buffer, originalName: string): Promise<string>;
  read(storageKey: string): Promise<Readable>;
  delete(storageKey: string): Promise<void>;
}

function safeExtension(originalName: string): string {
  const ext = path.extname(originalName).toLowerCase();
  if (ext === '.pdf' || ext === '.docx' || ext === '.txt' || ext === '.md') {
    return ext;
  }
  return '';
}

export class LocalStorageAdapter implements StorageAdapter {
  private readonly baseDir: string;

  constructor(uploadDir: string) {
    this.baseDir = path.resolve(uploadDir);
  }

  private resolveKey(storageKey: string): string {
    const fileName = path.basename(storageKey);
    if (!fileName || fileName !== storageKey) {
      throw new Error('Invalid storage key.');
    }
    return path.join(this.baseDir, fileName);
  }

  async save(buffer: Buffer, originalName: string): Promise<string> {
    await fsPromises.mkdir(this.baseDir, { recursive: true });
    const key = `${crypto.randomUUID()}${safeExtension(originalName)}`;
    const targetPath = this.resolveKey(key);
    await fsPromises.writeFile(targetPath, buffer);
    return key;
  }

  async read(storageKey: string): Promise<Readable> {
    const targetPath = this.resolveKey(storageKey);
    await fsPromises.access(targetPath, fs.constants.R_OK);
    return fs.createReadStream(targetPath);
  }

  async delete(storageKey: string): Promise<void> {
    const targetPath = this.resolveKey(storageKey);
    try {
      await fsPromises.unlink(targetPath);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') {
        throw err;
      }
    }
  }
}

export interface S3StorageConfig {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export function normalizeS3EndpointAndRegion(rawEndpoint: string): {
  endpoint: string;
  region: string;
} {
  const trimmed = rawEndpoint.trim().replace(/\/+$/, '');
  const endpoint = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let region = 'us-east-1';
  try {
    const host = new URL(endpoint).hostname;
    const b2Match = host.match(/^s3\.([a-z0-9-]+)\.backblazeb2\.com$/i);
    if (b2Match) {
      region = b2Match[1];
    }
  } catch {
    // Keep fallback region
  }
  return { endpoint, region };
}

export class S3StorageAdapter implements StorageAdapter {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(config: S3StorageConfig) {
    this.bucket = config.bucket;
    const { endpoint, region } = normalizeS3EndpointAndRegion(config.endpoint);
    this.client = new S3Client({
      endpoint,
      region,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
      forcePathStyle: true,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }

  async save(buffer: Buffer, originalName: string): Promise<string> {
    const key = `uploads/${crypto.randomUUID()}${safeExtension(originalName)}`;
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: buffer,
      })
    );
    return key;
  }

  async read(storageKey: string): Promise<Readable> {
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
      })
    );
    if (!res.Body) {
      throw new Error('Stored file body is empty.');
    }
    if (res.Body instanceof Readable) {
      return res.Body;
    }
    return Readable.fromWeb(res.Body.transformToWebStream() as never);
  }

  async delete(storageKey: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
      })
    );
  }
}

export function createStorageAdapter(config: {
  uploadDir: string;
  s3Endpoint?: string;
  s3Bucket?: string;
  s3AccessKeyId?: string;
  s3SecretAccessKey?: string;
}): StorageAdapter {
  if (
    config.s3Endpoint &&
    config.s3Bucket &&
    config.s3AccessKeyId &&
    config.s3SecretAccessKey
  ) {
    return new S3StorageAdapter({
      endpoint: config.s3Endpoint,
      bucket: config.s3Bucket,
      accessKeyId: config.s3AccessKeyId,
      secretAccessKey: config.s3SecretAccessKey,
    });
  }
  return new LocalStorageAdapter(config.uploadDir);
}
