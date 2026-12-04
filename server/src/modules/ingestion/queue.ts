import { EmbeddingClient } from '../../ai/embeddings';
import { prisma } from '../../lib/prisma';
import { StorageAdapter } from '../../lib/storage';
import { processDocument } from './worker';

export interface IngestionQueue {
  enqueue(documentId: string): void;
  recoverOnStartup(): Promise<void>;
  waitForIdle(): Promise<void>;
}

export function createIngestionQueue(deps: {
  storage: StorageAdapter;
  embeddings: EmbeddingClient;
}): IngestionQueue {
  const pending: string[] = [];
  const pendingSet = new Set<string>();
  let running = false;
  let idleWaiters: Array<() => void> = [];

  const notifyIdle = () => {
    if (!running && pending.length === 0) {
      const waiters = idleWaiters;
      idleWaiters = [];
      for (const resolve of waiters) {
        resolve();
      }
    }
  };

  const drain = async () => {
    if (running) return;
    running = true;

    try {
      while (pending.length > 0) {
        const docId = pending.shift()!;
        pendingSet.delete(docId);
        await processDocument(docId, deps);
      }
    } finally {
      running = false;
      notifyIdle();
    }
  };

  return {
    enqueue(documentId: string) {
      if (pendingSet.has(documentId)) return;
      pendingSet.add(documentId);
      pending.push(documentId);
      void drain();
    },

    async recoverOnStartup() {
      await prisma.document.updateMany({
        where: {
          status: { in: ['EXTRACTING', 'EMBEDDING'] },
        },
        data: {
          status: 'FAILED',
          processingError: 'Processing was interrupted. Click Reprocess.',
        },
      });

      const queued = await prisma.document.findMany({
        where: { status: 'QUEUED' },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });

      for (const row of queued) {
        this.enqueue(row.id);
      }
    },

    waitForIdle() {
      if (!running && pending.length === 0) {
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        idleWaiters.push(resolve);
      });
    },
  };
}

