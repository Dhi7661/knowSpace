import { loadEnv } from './config/env';
import { createApp } from './app';
import { createStorageAdapter } from './lib/storage';

const env = loadEnv();
const storage = createStorageAdapter({
  uploadDir: env.UPLOAD_DIR,
  s3Endpoint: env.S3_ENDPOINT,
  s3Bucket: env.S3_BUCKET,
  s3AccessKeyId: env.S3_ACCESS_KEY_ID,
  s3SecretAccessKey: env.S3_SECRET_ACCESS_KEY,
});

const app = createApp({
  clientOrigin: env.CLIENT_ORIGIN,
  jwtSecret: env.JWT_SECRET,
  jwtExpiresIn: env.JWT_EXPIRES_IN,
  maxUploadMb: env.MAX_UPLOAD_MB,
  storage,
  isProduction: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test',
});

app.listen(env.PORT, () => {
  console.log(`KnowSpace API listening on port ${env.PORT} (${env.NODE_ENV})`);
});
