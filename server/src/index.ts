import { loadEnv } from './config/env';
import { createApp } from './app';

const env = loadEnv();

const app = createApp({
  clientOrigin: env.CLIENT_ORIGIN,
  isProduction: env.NODE_ENV === 'production',
});

app.listen(env.PORT, () => {
  console.log(`KnowSpace API listening on port ${env.PORT} (${env.NODE_ENV})`);
});

