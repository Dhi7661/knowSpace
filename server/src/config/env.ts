import 'dotenv/config';
import { z } from 'zod';

const optionalScore = z.preprocess(
  (val) => (val === '' || val === undefined ? undefined : val),
  z.coerce.number().min(0).max(1).optional()
);

const optionalNonEmptyString = z.preprocess(
  (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
  z.string().trim().min(1).optional()
);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_ORIGIN: z.string().url('CLIENT_ORIGIN must be a valid URL'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().min(1, 'JWT_EXPIRES_IN is required'),
  GEMINI_API_KEY: z.string().min(1, 'GEMINI_API_KEY is required'),
  GEMINI_EMBEDDING_MODEL: z.string().min(1, 'GEMINI_EMBEDDING_MODEL is required'),
  EMBEDDING_DIMENSIONS: z.coerce
    .number()
    .int()
    .refine((v) => v === 768, { message: 'EMBEDDING_DIMENSIONS must equal 768' }),
  GEMINI_CHAT_MODEL: z.string().min(1, 'GEMINI_CHAT_MODEL is required'),
  RETRIEVAL_TOP_K: z.coerce.number().int().positive('RETRIEVAL_TOP_K must be a positive integer'),
  RETRIEVAL_MIN_SCORE: optionalScore,
  UPLOAD_DIR: z.string().min(1, 'UPLOAD_DIR is required'),
  MAX_UPLOAD_MB: z.coerce.number().positive('MAX_UPLOAD_MB must be a positive number'),
  CHAT_RATE_LIMIT_PER_MIN: z.coerce
    .number()
    .int()
    .positive('CHAT_RATE_LIMIT_PER_MIN must be a positive integer'),
  S3_ENDPOINT: optionalNonEmptyString,
  S3_BUCKET: optionalNonEmptyString,
  S3_ACCESS_KEY_ID: optionalNonEmptyString,
  S3_SECRET_ACCESS_KEY: optionalNonEmptyString,
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(raw: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => {
        const key = issue.path.join('.') || 'ENV';
        return `- ${key}: ${issue.message}`;
      })
      .join('\n');
    console.error(`Invalid environment configuration:\n${details}`);
    process.exit(1);
  }
  return parsed.data;
}
