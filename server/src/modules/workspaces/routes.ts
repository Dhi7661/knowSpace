import { Router } from 'express';
import { assertNotDemoSampleWorkspaceMutation } from '../../lib/demo';
import { StorageAdapter } from '../../lib/storage';
import { createAuthMiddleware } from '../../middleware/auth';
import { requireWorkspaceOwner } from '../../middleware/ownership';
import { validateBody, validateParams } from '../../middleware/validate';
import {
  createWorkspaceSchema,
  updateWorkspaceSchema,
  workspaceIdParamSchema,
} from './schema';
import {
  createWorkspace,
  deleteWorkspace,
  getWorkspace,
  listWorkspaces,
  updateWorkspace,
} from './service';

export function createWorkspacesRouter(jwtSecret: string, storage?: StorageAdapter) {
  const router = Router();
  const requireAuth = createAuthMiddleware(jwtSecret);

  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const workspaces = await listWorkspaces(req.user!.id);
      res.status(200).json({ workspaces });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/:id',
    validateParams(workspaceIdParamSchema),
    requireWorkspaceOwner,
    async (req, res, next) => {
      try {
        const workspace = await getWorkspace(req.user!.id, req.workspace!.id);
        res.status(200).json({ workspace });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/', validateBody(createWorkspaceSchema), async (req, res, next) => {
    try {
      const workspace = await createWorkspace(req.user!.id, req.body);
      res.status(201).json({ workspace });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/:id',
    validateParams(workspaceIdParamSchema),
    requireWorkspaceOwner,
    validateBody(updateWorkspaceSchema),
    async (req, res, next) => {
      try {
        assertNotDemoSampleWorkspaceMutation(req.user!.email, req.workspace!.name);
        const workspace = await updateWorkspace(req.user!.id, req.workspace!.id, req.body);
        res.status(200).json({ workspace });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/:id',
    validateParams(workspaceIdParamSchema),
    requireWorkspaceOwner,
    async (req, res, next) => {
      try {
        assertNotDemoSampleWorkspaceMutation(req.user!.email, req.workspace!.name);
        await deleteWorkspace(req.user!.id, req.workspace!.id, storage);
        res.status(204).send();
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
