# Deployment

Three services are deployed separately: the Next.js frontend, the Express API, and the database. File storage is a fourth service in production.

## Services

| Service | Provider (plan) | What it runs |
|---|---|---|
| Frontend | Vercel | Next.js app from the repository root |
| API | Render or Railway | Express app in `server/` |
| Database | Neon or Supabase | PostgreSQL with pgvector |
| Files | Backblaze B2 (S3-compatible) | Uploaded documents |

## Steps

1. **Database.** Create a Postgres database on Neon or Supabase. Enable pgvector with `CREATE EXTENSION vector;`. Copy the connection string.
2. **File storage.** Create a Backblaze B2 bucket and application key (D012). Add the S3-compatible storage adapter in M3/M11 and store the credentials as environment variables.
3. **API.** Create a service on Render or Railway with the root directory set to `server/`.
   - Build command: `npm install --include=dev && npx prisma migrate deploy && npm run build`
   - Start command: `node dist/index.js`
   - Set every API environment variable (table below).
4. **Frontend.** Create a Vercel project with the repository root as its root directory.
   - Build command: `npm run build`
   - Set the environment variables for the frontend (table below).
   - Use the standard Next.js deployment settings.
5. **Seed.** In production (`NODE_ENV=production`), the API automatically runs the idempotent demo seeder (`ensureDemoSeeded`) asynchronously after startup unless `SEED_DEMO_ON_START=false`, so free hosting without interactive shell access is seeded automatically. Locally, run `cd server && npm run seed`.
6. **Check.** Run the post-deploy checklist below.

## Environment variables by service

**API service (Render or Railway)**

| Variable | Notes |
|---|---|
| `NODE_ENV` | `production` |
| `PORT` | Set by the host, or 4000 |
| `CLIENT_ORIGIN` | The frontend's public URL |
| `DATABASE_URL` | Neon or Supabase connection string |
| `JWT_SECRET` | Long random string. Generate a new one for production. |
| `JWT_EXPIRES_IN` | For example `7d` |
| `GEMINI_API_KEY` | Production key. Never reuse a key that was ever committed. |
| `GEMINI_EMBEDDING_MODEL` | `gemini-embedding-001` (verify) |
| `EMBEDDING_DIMENSIONS` | `768` |
| `GEMINI_CHAT_MODEL` | Verify the current name |
| `RETRIEVAL_TOP_K` | `6` |
| `RETRIEVAL_MIN_SCORE` | From the evaluation |
| `MAX_UPLOAD_MB` | `10` |
| `CHAT_RATE_LIMIT_PER_MIN` | For example `10` |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Backblaze B2 S3-compatible credentials (added to `server/.env.example` when the S3 adapter is built in M3). |

`UPLOAD_DIR` is for local development only. Don't rely on local disk in production.

**Frontend (Vercel)**

| Variable | Notes |
|---|---|
| `NEXT_PUBLIC_API_URL` | Public API URL. Required unless D008 option B is chosen. |
| `API_ORIGIN` | Server-side rewrite target, used only with D008 option B. Not a `NEXT_PUBLIC_` variable. |

## D008 option B: rewrites

If the auth decision is option B, the Next.js app proxies `/api/*` to the API. Set the rewrite destination from `API_ORIGIN`, which is read on the server. Check three things before you rely on it: SSE streams aren't buffered, `Set-Cookie` headers pass through, and the cookie is accepted by the browser on the frontend's domain.

## Gotchas

- Free API instances often sleep when idle, so the first request can take 30 seconds or more. Mention this in the README.
- Don't store uploads on local disk in production. Free hosts usually have no persistent disk.
- Gemini free-tier quotas can run out during a demo. Keep the chat rate limit and show a clear message when the quota is reached.
- Allow only the frontend origin in CORS.
- Test the production build locally before you deploy: `npm run build && npm start` in both `server/` and the frontend root.
- Enable pgvector before running `prisma migrate deploy`. The migration fails without it.
- Free-tier limits change. Check them on the day you deploy.

## Post-deploy checklist

- [ ] Register a new account on the public URL.
- [ ] Create a workspace and upload a sample document. Confirm it reaches READY.
- [ ] Ask an answerable question. Click a citation and confirm the document opens at the right place.
- [ ] Ask an unanswerable question and confirm the "not found" message.
- [ ] Log in as a second account and confirm it can't see the first account's workspace (404).
- [ ] Confirm the demo banner is visible.
- [ ] Confirm the privacy page loads.
- [ ] Confirm no secret appears in the browser (View Source, Network tab, and the built JavaScript).

## Rollback

Redeploy the previous commit for the frontend or API. Don't roll back a database migration by hand. Write a new forward migration instead.
