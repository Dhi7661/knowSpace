import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { AppError } from '../../lib/errors';
import { validateBody, validateParams } from '../../middleware/validate';
import {
  closeRoomBodySchema,
  joinRoomSchema,
  relayBinaryHeadersSchema,
  relayBodySchema,
  roomCodeParamSchema,
  roomEventsQuerySchema,
  signalBodySchema,
} from './schema';
import { P2pRoomStore } from './store';

export interface P2pRouterOptions {
  isTest?: boolean;
  roomRateLimitPer15Min?: number;
}

export function createP2pRouter({
  isTest = false,
  roomRateLimitPer15Min = 30,
}: P2pRouterOptions = {}) {
  const router = Router();
  const store = new P2pRoomStore();

  const createLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: roomRateLimitPer15Min,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => Boolean(isTest),
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many P2P share rooms created. Please wait a few minutes.',
      },
    },
  });

  // Public (no login required): signaling only; zero file bytes touch the server.
  router.post('/rooms', createLimiter, (_req, res, next) => {
    try {
      const created = store.createRoom();
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/rooms/:code/join',
    validateParams(roomCodeParamSchema),
    validateBody(joinRoomSchema),
    (req, res, next) => {
      try {
        const joined = store.joinRoom(req.params.code as string, req.body.pin);
        res.status(200).json(joined);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/rooms/:code/events',
    validateParams(roomCodeParamSchema),
    (req, res, next) => {
      try {
        const parsedQuery = roomEventsQuerySchema.safeParse(req.query);
        if (!parsedQuery.success) {
          const msg = parsedQuery.error.issues
            .map((i) => `${i.path.join('.') || 'query'}: ${i.message}`)
            .join('; ');
          return next(new AppError(400, 'VALIDATION_ERROR', msg));
        }
        const detach = store.attachEventStream(
          req.params.code as string,
          parsedQuery.data.role,
          parsedQuery.data.token,
          res
        );
        req.on('close', detach);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/rooms/:code/poll',
    validateParams(roomCodeParamSchema),
    (req, res, next) => {
      try {
        const parsedQuery = roomEventsQuerySchema.safeParse(req.query);
        if (!parsedQuery.success) {
          const msg = parsedQuery.error.issues
            .map((i) => `${i.path.join('.') || 'query'}: ${i.message}`)
            .join('; ');
          return next(new AppError(400, 'VALIDATION_ERROR', msg));
        }
        res.setHeader('Cache-Control', 'no-store');
        const payload = store.pollEvents(
          req.params.code as string,
          parsedQuery.data.role,
          parsedQuery.data.token
        );
        res.status(200).json(payload);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/rooms/:code/signal',
    validateParams(roomCodeParamSchema),
    validateBody(signalBodySchema),
    (req, res, next) => {
      try {
        store.relaySignal(req.params.code as string, req.body.token, {
          type: req.body.type,
          payload: req.body.payload,
        });
        res.status(204).send();
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/rooms/:code/relay',
    validateParams(roomCodeParamSchema),
    express.raw({ type: 'application/octet-stream', limit: '320kb' }),
    (req, res, next) => {
      try {
        if (req.is('application/octet-stream')) {
          const parsedHeaders = relayBinaryHeadersSchema.safeParse({
            token: req.get('X-P2P-Token'),
            fileIndex: req.get('X-P2P-File-Index'),
            seq: req.get('X-P2P-Seq'),
          });
          if (!parsedHeaders.success) {
            const msg = parsedHeaders.error.issues
              .map((i) => `${i.path.join('.') || 'header'}: ${i.message}`)
              .join('; ');
            return next(new AppError(400, 'VALIDATION_ERROR', msg));
          }
          if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
            return next(new AppError(400, 'VALIDATION_ERROR', 'Empty binary relay chunk.'));
          }
          const result = store.relayPayload(
            req.params.code as string,
            parsedHeaders.data.token,
            {
              kind: 'chunk',
              fileIndex: parsedHeaders.data.fileIndex,
              seq: parsedHeaders.data.seq,
              data: req.body.toString('base64'),
            }
          );
          res.status(result.queued ? 200 : 202).json(result);
          return;
        }

        const parsedBody = relayBodySchema.safeParse(req.body);
        if (!parsedBody.success) {
          const msg = parsedBody.error.issues
            .map((i) => `${i.path.join('.') || 'body'}: ${i.message}`)
            .join('; ');
          return next(new AppError(400, 'VALIDATION_ERROR', msg));
        }

        const result = store.relayPayload(
          req.params.code as string,
          parsedBody.data.token,
          {
            kind: parsedBody.data.kind,
            fileIndex: parsedBody.data.fileIndex,
            seq: parsedBody.data.seq,
            data: parsedBody.data.data,
          }
        );
        res.status(result.queued ? 200 : 202).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/rooms/:code',
    validateParams(roomCodeParamSchema),
    validateBody(closeRoomBodySchema),
    (req, res, next) => {
      try {
        store.closeRoom(req.params.code as string, req.body.token);
        res.status(204).send();
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/rooms/:code/relay',
    validateParams(roomCodeParamSchema),
    express.raw({ type: 'application/octet-stream', limit: '320kb' }),
    (req, res, next) => {
      try {
        if (req.is('application/octet-stream')) {
          const parsedHeaders = relayBinaryHeadersSchema.safeParse({
            token: req.get('X-P2P-Token'),
            fileIndex: req.get('X-P2P-File-Index'),
            seq: req.get('X-P2P-Seq'),
          });
          if (!parsedHeaders.success) {
            const msg = parsedHeaders.error.issues
              .map((i) => `${i.path.join('.') || 'header'}: ${i.message}`)
              .join('; ');
            return next(new AppError(400, 'VALIDATION_ERROR', msg));
          }
          if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
            return next(new AppError(400, 'VALIDATION_ERROR', 'Empty binary relay chunk.'));
          }
          const result = store.relayPayload(
            req.params.code as string,
            parsedHeaders.data.token,
            {
              kind: 'chunk',
              fileIndex: parsedHeaders.data.fileIndex,
              seq: parsedHeaders.data.seq,
              data: req.body.toString('base64'),
            }
          );
          res.status(result.queued ? 200 : 202).json(result);
          return;
        }

        const parsedBody = relayBodySchema.safeParse(req.body);
        if (!parsedBody.success) {
          const msg = parsedBody.error.issues
            .map((i) => `${i.path.join('.') || 'body'}: ${i.message}`)
            .join('; ');
          return next(new AppError(400, 'VALIDATION_ERROR', msg));
        }

        const result = store.relayPayload(
          req.params.code as string,
          parsedBody.data.token,
          {
            kind: parsedBody.data.kind,
            fileIndex: parsedBody.data.fileIndex,
            seq: parsedBody.data.seq,
            data: parsedBody.data.data,
          }
        );
        res.status(result.queued ? 200 : 202).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

