import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { loadEnv } from './config/env';
import { prisma } from './lib/prisma';
import { StorageAdapter, createStorageAdapter } from './lib/storage';
import { EmbeddingClient, createGeminiEmbeddingClient } from './ai/embeddings';
import { processDocument } from './modules/ingestion/worker';

const BCRYPT_ROUNDS = 12;
const DEMO_WORKSPACE_NAME = 'KnowSpace Sample Library';
const DEMO_WORKSPACE_DESCRIPTION =
  'Sample workspace containing Markdown, TXT, and multi-page PDF documents with verified citations.';

function buildSamplePdfBuffer(pages: string[]): Buffer {
  const objects: string[] = [];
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

async function resolveSampleDocsDir(): Promise<string> {
  const candidates = [
    path.resolve(__dirname, '../../eval/sample-docs'),
    path.resolve(process.cwd(), '../eval/sample-docs'),
    path.resolve(process.cwd(), 'eval/sample-docs'),
  ];
  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // keep searching
    }
  }
  throw new Error('Could not locate eval/sample-docs directory.');
}

interface SeedDocSpec {
  originalFileName: string;
  mimeType: string;
  buffer: Buffer;
}

async function loadSeedDocuments(): Promise<SeedDocSpec[]> {
  const sampleDir = await resolveSampleDocsDir();
  const files: Array<{ name: string; mimeType: string }> = [
    { name: 'rag-architecture.md', mimeType: 'text/markdown' },
    { name: 'distributed-systems.md', mimeType: 'text/markdown' },
    { name: 'relational-databases.md', mimeType: 'text/markdown' },
    { name: 'software-testing.txt', mimeType: 'text/plain' },
  ];

  const loaded: SeedDocSpec[] = await Promise.all(
    files.map(async (f) => ({
      originalFileName: f.name,
      mimeType: f.mimeType,
      buffer: await fs.readFile(path.join(sampleDir, f.name)),
    }))
  );

  loaded.push({
    originalFileName: 'knowspace-overview.pdf',
    mimeType: 'application/pdf',
    buffer: buildSamplePdfBuffer([
      [
        'KnowSpace AI Overview - Architecture and Ingestion',
        'KnowSpace AI is a workspace-scoped RAG application with strict numbered citations.',
        'Uploaded files are validated by size, extension, MIME type, and magic bytes before queuing.',
        'The ingestion worker extracts text per page for PDF, per section for DOCX/MD, and per lines for TXT.',
        'Chunks use 800-character segments with 120-character overlap and 768-dimension Gemini embeddings.',
      ].join('\n'),
      [
        'KnowSpace AI Overview - Retrieval and Verification',
        'Vector search filters every candidate chunk by workspace owner and document READY status.',
        'A similarity threshold of 0.60 refuses unsupported questions instead of guessing answers.',
        'Citation markers returned by the model are verified server-side against retrieved source numbers.',
        'Study tools provide cached map-reduce summaries and schema-validated quizzes with explanations.',
      ].join('\n'),
    ]),
  });

  return loaded;
}

export interface DemoSeedOptions {
  storage: StorageAdapter;
  embeddings: EmbeddingClient;
  demoEmail?: string;
  demoPassword?: string;
  demoName?: string;
}

export async function ensureDemoSeeded({
  storage,
  embeddings,
  demoEmail = process.env.DEMO_EMAIL || 'demo@knowspace.app',
  demoPassword = process.env.DEMO_PASSWORD || 'KnowSpaceDemo123!',
  demoName = process.env.DEMO_NAME || 'KnowSpace Demo',
}: DemoSeedOptions): Promise<void> {
  const normalizedEmail = demoEmail.trim().toLowerCase();
  const normalizedName = demoName.trim();

  let user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true, email: true, name: true },
  });

  if (!user) {
    const passwordHash = await bcrypt.hash(demoPassword, BCRYPT_ROUNDS);
    user = await prisma.user.upsert({
      where: { email: normalizedEmail },
      update: {},
      create: {
        name: normalizedName,
        email: normalizedEmail,
        passwordHash,
      },
      select: { id: true, email: true, name: true },
    });
    console.log(`Seeded demo user: ${user.email}`);
  }

  let workspace = await prisma.workspace.findFirst({
    where: { userId: user.id, name: DEMO_WORKSPACE_NAME },
    select: { id: true, name: true },
  });

  if (!workspace) {
    workspace = await prisma.workspace.create({
      data: {
        userId: user.id,
        name: DEMO_WORKSPACE_NAME,
        description: DEMO_WORKSPACE_DESCRIPTION,
      },
      select: { id: true, name: true },
    });
    console.log(`Seeded demo workspace: ${workspace.name}`);
  }

  const docs = await loadSeedDocuments();

  for (const docSpec of docs) {
    const sha256 = crypto.createHash('sha256').update(docSpec.buffer).digest('hex');
    const existing = await prisma.document.findFirst({
      where: {
        workspaceId: workspace.id,
        sha256,
      },
      select: { id: true, status: true, storageKey: true },
    });

    if (existing && existing.status !== 'FAILED') {
      continue;
    }

    let documentId: string;
    if (existing) {
      const storageKey = await storage.save(docSpec.buffer, docSpec.originalFileName);
      await prisma.document.update({
        where: { id: existing.id },
        data: {
          storageKey,
          status: 'QUEUED',
          processingError: null,
        },
      });
      await storage.delete(existing.storageKey).catch(() => undefined);
      documentId = existing.id;
      console.log(`Re-processing demo document ${docSpec.originalFileName} (${documentId})...`);
    } else {
      const storageKey = await storage.save(docSpec.buffer, docSpec.originalFileName);
      const created = await prisma.document.create({
        data: {
          workspaceId: workspace.id,
          originalFileName: docSpec.originalFileName,
          storageKey,
          mimeType: docSpec.mimeType,
          fileSize: docSpec.buffer.length,
          sha256,
          status: 'QUEUED',
        },
        select: { id: true },
      });
      documentId = created.id;
      console.log(`Uploaded demo document ${docSpec.originalFileName} (${documentId}), indexing...`);
    }

    await processDocument(documentId, { storage, embeddings });

    const finalDoc = await prisma.document.findUnique({
      where: { id: documentId },
      select: { status: true, processingError: true },
    });
    console.log(
      ` -> ${docSpec.originalFileName}: ${finalDoc?.status ?? 'UNKNOWN'}${
        finalDoc?.processingError ? ` (${finalDoc.processingError})` : ''
      }`
    );
  }
}

async function main() {
  const env = loadEnv();
  const storage = createStorageAdapter({
    uploadDir: env.UPLOAD_DIR,
    s3Endpoint: env.S3_ENDPOINT,
    s3Bucket: env.S3_BUCKET,
    s3AccessKeyId: env.S3_ACCESS_KEY_ID,
    s3SecretAccessKey: env.S3_SECRET_ACCESS_KEY,
  });

  const embeddings = createGeminiEmbeddingClient({
    apiKey: env.GEMINI_API_KEY,
    model: env.GEMINI_EMBEDDING_MODEL,
    dimensions: env.EMBEDDING_DIMENSIONS,
  });

  await ensureDemoSeeded({ storage, embeddings });
  console.log('Demo seed check complete.');
}

if (require.main === module) {
  main()
    .catch((err) => {
      console.error('Seed failed:', err instanceof Error ? err.message : err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

