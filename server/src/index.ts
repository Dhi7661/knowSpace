import { loadEnv } from './config/env';
import { createApp } from './app';

const env = loadEnv();

const app = createApp({
  clientOrigin: env.CLIENT_ORIGIN,
  jwtSecret: env.JWT_SECRET,
  jwtExpiresIn: env.JWT_EXPIRES_IN,
  isProduction: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test',
});

app.listen(env.PORT, () => {
  console.log(`KnowSpace API listening on port ${env.PORT} (${env.NODE_ENV})`);
});
