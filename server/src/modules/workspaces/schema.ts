import { z } from 'zod';

export const workspaceIdParamSchema = z
  .object({
    id: z.string().trim().min(1, 'Workspace ID is required'),
  })
  .strict();

export const createWorkspaceSchema = z
  .object({
    name: z.string().trim().min(1, 'Workspace name is required').max(120),
    description: z.string().trim().max(500).optional(),
  })
  .strict();

export const updateWorkspaceSchema = z
  .object({
    name: z.string().trim().min(1, 'Workspace name is required').max(120).optional(),
    description: z.string().trim().max(500).nullable().optional(),
  })
  .strict()
  .refine((data) => data.name !== undefined || data.description !== undefined, {
    message: 'At least one field must be provided',
  });

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;

