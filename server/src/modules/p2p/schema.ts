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
    type: z.enum(['offer', 'answer', 'ice']),
    payload: z.record(z.unknown()),
  })
  .strict();

export const closeRoomBodySchema = z
  .object({
    token: z.string().trim().min(16, 'Invalid peer token.').max(128),
  })
  .strict();

