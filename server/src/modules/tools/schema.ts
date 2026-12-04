import { z } from 'zod';

export const documentToolParamSchema = z
  .object({
    id: z.string().trim().min(1, 'Document ID is required').max(64),
  })
  .strict();

export const quizIdParamSchema = z
  .object({
    id: z.string().trim().min(1, 'Quiz ID is required').max(64),
  })
  .strict();

export const summaryRequestSchema = z
  .object({
    refresh: z.boolean().default(false),
  })
  .strict();

export const createQuizRequestSchema = z
  .object({
    count: z.coerce.number().int().min(1).max(20).default(5),
    difficulty: z.enum(['Basic', 'Medium', 'Hard']).default('Medium'),
    questionType: z.enum(['MCQ', 'TRUE_FALSE', 'MIXED']).default('MIXED'),
  })
  .strict();

export const submitQuizAttemptSchema = z
  .object({
    answers: z
      .array(
        z
          .object({
            questionId: z.string().trim().min(1),
            answer: z.string().trim(),
          })
          .strict()
      )
      .min(1, 'At least one answer is required'),
  })
  .strict();

const rawQuestionSchema = z.object({
  type: z.enum(['MCQ', 'TRUE_FALSE']),
  question: z.string().trim().min(5),
  options: z.array(z.string().trim().min(1)).nullable().optional(),
  answer: z.string().trim().min(1),
  explanation: z.string().trim().min(3),
  locator: z.string().trim().min(1),
});

const rawQuizOutputSchema = z.object({
  questions: z.array(rawQuestionSchema).min(1),
});

export interface ValidatedQuizQuestion {
  type: 'MCQ' | 'TRUE_FALSE';
  question: string;
  options: string[];
  answer: string;
  explanation: string;
  locator: string;
}

function stripMarkdownJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

export function validateGeneratedQuizJson(
  rawText: string,
  allowedLocators: Set<string>
): ValidatedQuizQuestion[] {
  const cleaned = stripMarkdownJsonFences(rawText);
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(
      `Invalid JSON syntax: ${err instanceof Error ? err.message : 'parse failed'}`
    );
  }

  const parsed = rawQuizOutputSchema.safeParse(parsedJson);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
      .join('; ');
    throw new Error(`Schema validation failed: ${details}`);
  }

  const validated: ValidatedQuizQuestion[] = [];
  for (let idx = 0; idx < parsed.data.questions.length; idx += 1) {
    const q = parsed.data.questions[idx];
    const locator = q.locator.trim();
    if (!allowedLocators.has(locator)) {
      throw new Error(
        `Question ${idx + 1} locator "${locator}" does not match any provided excerpt locator.`
      );
    }

    if (q.type === 'MCQ') {
      const options = q.options ?? [];
      if (options.length !== 4) {
        throw new Error(
          `Question ${idx + 1} (MCQ) must have exactly 4 options (received ${options.length}).`
        );
      }
      const matchedOpt = options.find((o) => o === q.answer);
      if (!matchedOpt) {
        throw new Error(
          `Question ${idx + 1} answer "${q.answer}" must exactly match one of its 4 options.`
        );
      }
      validated.push({
        type: 'MCQ',
        question: q.question,
        options,
        answer: matchedOpt,
        explanation: q.explanation,
        locator,
      });
    } else {
      const lowerAns = q.answer.toLowerCase();
      if (lowerAns !== 'true' && lowerAns !== 'false') {
        throw new Error(
          `Question ${idx + 1} (TRUE_FALSE) answer must be "True" or "False".`
        );
      }
      validated.push({
        type: 'TRUE_FALSE',
        question: q.question,
        options: ['True', 'False'],
        answer: lowerAns === 'true' ? 'True' : 'False',
        explanation: q.explanation,
        locator,
      });
    }
  }

  return validated;
}

