import { z } from 'zod';
import { ANSWER_LENGTHS, ANSWER_STYLES } from '../../ai/prompts/chat';

export const idParamSchema = z
  .object({
    id: z.string().trim().min(1, 'ID is required').max(64),
  })
  .strict();

export const createChatSchema = z
  .object({
    title: z.string().trim().min(1, 'Title cannot be empty').max(120).optional(),
  })
  .strict();

export const renameChatSchema = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(120),
  })
  .strict();

export const sendMessageSchema = z
  .object({
    content: z.string().trim().min(1, 'Question cannot be empty').max(4000).optional(),
    style: z.enum(ANSWER_STYLES).default('Simple'),
    length: z.enum(ANSWER_LENGTHS).default('Medium'),
    regenerate: z.boolean().default(false),
    documentIds: z.array(z.string().trim().min(1).max(64)).max(50).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (!val.regenerate && (!val.content || val.content.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['content'],
        message: 'Question content is required unless regenerate is true.',
      });
    }
  });

export const feedbackSchema = z
  .object({
    value: z.union([z.literal(1), z.literal(-1)]),
  })
  .strict();

export type CreateChatInput = z.infer<typeof createChatSchema>;
export type RenameChatInput = z.infer<typeof renameChatSchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type FeedbackInput = z.infer<typeof feedbackSchema>;
