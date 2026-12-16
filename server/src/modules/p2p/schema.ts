import { z } from 'zod';

export const roomCodeParamSchema = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^[A-Z0-9]{6,12}$/, 'Invalid share room code.'),
  })
  .strict();

export const joinRoomSchema = z
  .object({
    pin: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'PIN must be a 6-digit number.'),
  })
  .strict();

export const roomEventsQuerySchema = z
  .object({
    role: z.enum(['sender', 'receiver']).optional(),
    token: z.string().trim().min(16, 'Invalid peer token.').max(128),
  })
  .strict();

export const signalBodySchema = z
  .object({
    token: z.string().trim().min(16, 'Invalid peer token.').max(128),
    type: z.enum(['offer', 'answer', 'ice', 'relay_start']),
    payload: z.record(z.unknown()),
  })
  .strict();

export const relayBodySchema = z
  .object({
    token: z.string().trim().min(16, 'Invalid peer token.').max(128),
    kind: z.enum(['control', 'chunk']),
    fileIndex: z.number().int().min(0).max(19).optional(),
    seq: z.number().int().min(0).max(100_000).optional(),
    data: z.string().min(1).max(360_000),
  })
  .strict();

export const relayBinaryHeadersSchema = z.object({
  token: z.string().trim().min(16, 'Invalid peer token.').max(128),
  fileIndex: z.coerce.number().int().min(0).max(19),
  seq: z.coerce.number().int().min(0).max(100_000),
});

export const closeRoomBodySchema = z
  .object({
    token: z.string().trim().min(16, 'Invalid peer token.').max(128),
  })
  .strict();

