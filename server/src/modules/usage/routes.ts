import { Router } from 'express';
import { createAuthMiddleware } from '../../middleware/auth';
import { getUserUsageSummary } from './service';

export function createUsageRouter(jwtSecret: string) {
  const router = Router();
  router.use(createAuthMiddleware(jwtSecret));

  router.get('/', async (req, res, next) => {
    try {
      const usage = await getUserUsageSummary(req.user!.id);
      res.status(200).json({ usage });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

