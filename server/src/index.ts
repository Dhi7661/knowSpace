import { createGeminiChatClient } from './ai/chat';
import { createGeminiEmbeddingClient } from './ai/embeddings';
import { loadEnv } from './config/env';
import { createApp } from './app';
import { createStorageAdapter } from './lib/storage';
import { createIngestionQueue } from './modules/ingestion/queue';
import { ensureDemoSeeded } from './seed';

const env = loadEnv();
const storage = createStorageAdapter({
  uploadDir: env.UPLOAD_DIR,
  s3Endpoint: env.S3_ENDPOINT,
  s3Bucket: env.S3_BUCKET,
  s3AccessKeyId: env.S3_ACCESS_KEY_ID,
  s3SecretAccessKey: env.S3_SECRET_ACCESS_KEY,
});

const embeddings = createGeminiEmbeddingClient({
  apiKey: env.GEMINI_API_KEY,
  model: env.GEMINI_EMBEDDING_MODEL,
  dimensions: env.EMBEDDING_DIMENSIONS,
});

const chatClient = createGeminiChatClient({
  apiKey: env.GEMINI_API_KEY,
  model: env.GEMINI_CHAT_MODEL,
});

const ingestionQueue = createIngestionQueue({ storage, embeddings });

const app = createApp({
  clientOrigin: env.CLIENT_ORIGIN,
  jwtSecret: env.JWT_SECRET,
  jwtExpiresIn: env.JWT_EXPIRES_IN,
  maxUploadMb: env.MAX_UPLOAD_MB,
  storage,
  ingestionQueue,
  embeddings,
  chatClient,
  retrievalTopK: env.RETRIEVAL_TOP_K,
  retrievalMinScore: env.RETRIEVAL_MIN_SCORE,
  chatRateLimitPerMin: env.CHAT_RATE_LIMIT_PER_MIN,
  isProduction: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test',
});

async function start() {
  await ingestionQueue.recoverOnStartup();
  app.listen(env.PORT, () => {
    console.log(`KnowSpace API listening on port ${env.PORT} (${env.NODE_ENV})`);

    const shouldAutoSeed =
      env.NODE_ENV === 'production' && process.env.SEED_DEMO_ON_START !== 'false';
    if (shouldAutoSeed) {
      void ensureDemoSeeded({ storage, embeddings }).catch((err) => {
        console.error('Demo seed failed:', err instanceof Error ? err.message : err);
      });
    }
  });
}

start().catch((err) => {
  console.error('Failed to start KnowSpace API:', err instanceof Error ? err.message : err);
  process.exit(1);
});
