import { z } from 'zod';

export const documentIdParamSchema = z
  .object({
    id: z.string().trim().min(1, 'Document ID is required'),
  })
  .strict();
