import path from 'node:path';
import { NextFunction, Request, Response, Router } from 'express';
import multer from 'multer';
import { assertNotDemoSampleDocumentDelete } from '../../lib/demo';
import { AppError } from '../../lib/errors';
import { StorageAdapter } from '../../lib/storage';
import { createAuthMiddleware } from '../../middleware/auth';
import { requireDocumentOwner, requireWorkspaceOwner } from '../../middleware/ownership';
import { validateParams } from '../../middleware/validate';
import { IngestionQueue } from '../ingestion/queue';
import { workspaceIdParamSchema } from '../workspaces/schema';
import { documentChunkParamSchema, documentIdParamSchema } from './schema';
import {
  deleteDocumentById,
  getDocumentById,
  getDocumentChunkById,
  listAllUserDocuments,
  listDocumentChunks,
  listWorkspaceDocuments,
  reprocessDocumentById,
  uploadWorkspaceDocument,
} from './service';

export interface DocumentsRouterOptions {
  jwtSecret: string;
  maxUploadMb: number;
  storage: StorageAdapter;
  queue?: IngestionQueue;
}

function createMulterUpload(maxUploadMb: number) {
  return multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxUploadMb * 1024 * 1024,
      files: 1,
    },
  });
}

function sanitizeDownloadFilename(name: string): string {
  const base = path.basename(name).replace(/["\r\n]/g, '_');
  return base || 'document';
}

export function createWorkspaceDocumentsRouter({
  jwtSecret,
  maxUploadMb,
  storage,
  queue,
}: DocumentsRouterOptions) {
  const router = Router();
  const requireAuth = createAuthMiddleware(jwtSecret);
  const upload = createMulterUpload(maxUploadMb);

  router.use(requireAuth);

  router.get(
    '/:id/documents',
    validateParams(workspaceIdParamSchema),
    requireWorkspaceOwner,
    async (req, res, next) => {
      try {
        const documents = await listWorkspaceDocuments(req.user!.id, req.workspace!.id);
        res.status(200).json({ documents });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/documents',
    validateParams(workspaceIdParamSchema),
    requireWorkspaceOwner,
    (req: Request, res: Response, next: NextFunction) => {
      upload.single('file')(req, res, (err: unknown) => {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            return next(
              new AppError(
                413,
                'PAYLOAD_TOO_LARGE',
                `File exceeds the ${maxUploadMb} MB size limit.`
              )
            );
          }
          return next(new AppError(400, 'VALIDATION_ERROR', err.message));
        }
        if (err) {
          return next(err);
        }
        return next();
      });
    },
    async (req, res, next) => {
      try {
        if (!req.file) {
          return next(
            new AppError(400, 'VALIDATION_ERROR', 'Missing multipart field "file".')
          );
        }
        const document = await uploadWorkspaceDocument({
          userId: req.user!.id,
          workspaceId: req.workspace!.id,
          file: req.file,
          maxUploadMb,
          storage,
          queue,
        });
        return res.status(202).json({ document });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}

export function createDocumentsRouter({
  jwtSecret,
  storage,
  queue,
}: Omit<DocumentsRouterOptions, 'maxUploadMb'>) {
  const router = Router();
  const requireAuth = createAuthMiddleware(jwtSecret);

  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const documents = await listAllUserDocuments(req.user!.id);
      res.status(200).json({ documents });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/:id',
    validateParams(documentIdParamSchema),
    requireDocumentOwner,
    async (req, res, next) => {
      try {
        const document = await getDocumentById(req.user!.id, req.document!.id);
        res.status(200).json({ document });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/:id/file',
    validateParams(documentIdParamSchema),
    requireDocumentOwner,
    async (req, res, next) => {
      try {
        const doc = req.document!;
        const stream = await storage.read(doc.storageKey);
        const safeName = sanitizeDownloadFilename(doc.originalFileName);
        res.setHeader('Content-Type', doc.mimeType);
        res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
        res.setHeader('Cache-Control', 'private, no-store');
        stream.on('error', (err) => next(err));
        stream.pipe(res);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/:id/chunks',
    validateParams(documentIdParamSchema),
    requireDocumentOwner,
    async (req, res, next) => {
      try {
        const chunks = await listDocumentChunks(req.user!.id, req.document!.id);
        res.status(200).json({ chunks });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/:id/chunks/:chunkId',
    validateParams(documentChunkParamSchema),
    requireDocumentOwner,
    async (req, res, next) => {
      try {
        const chunkId = req.params.chunkId as string;
        const chunk = await getDocumentChunkById(
          req.user!.id,
          req.document!.id,
          chunkId
        );
        res.status(200).json({ chunk });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/reprocess',
    validateParams(documentIdParamSchema),
    requireDocumentOwner,
    async (req, res, next) => {
      try {
        const document = await reprocessDocumentById(
          req.user!.id,
          req.document!.id,
          queue
        );
        res.status(202).json({ document });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/:id',
    validateParams(documentIdParamSchema),
    requireDocumentOwner,
    async (req, res, next) => {
      try {
        await assertNotDemoSampleDocumentDelete(req.user!.email, req.document!.workspaceId);
        await deleteDocumentById(req.user!.id, req.document!.id, storage);
        res.status(204).send();
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
