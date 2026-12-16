import { z } from 'zod';

export const documentIdParamSchema = z
  .object({
    id: z.string().trim().min(1, 'Document ID is required'),
  })
  .strict();

export const documentChunkParamSchema = z
  .object({
    id: z.string().trim().min(1, 'Document ID is required'),
    chunkId: z.string().trim().min(1, 'Chunk ID is required'),
  })
  .strict();

export const findDocumentsSchema = z
  .object({
    query: z
      .string()
      .trim()
      .min(3, 'Please enter at least 3 characters describing what is in the document.')
      .max(1000, 'Description must be 1000 characters or fewer.'),
    workspaceId: z.string().trim().min(1).optional(),
    limit: z.number().int().min(1).max(10).optional().default(5),
  })
  .strict();
