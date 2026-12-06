# KnowSpace AI

Chat with your own documents. Every answer comes with numbered citations to the page or section it came from. If your documents don't contain the answer, the app says so.

> **Status:** v1.0 complete (M0–M11). See [DEVLOG.md](DEVLOG.md).

**Live demo:** https://know-space.vercel.app
**Demo login:** `demo@knowspace.app` / `KnowSpaceDemo123!` (one-click sign-in button on `/login`)

The free backend may sleep when idle, so the first request can take 30 seconds or more.

## Features

**Accounts and workspaces**
- Register, log in, log out, and delete your account
- Create, rename, and delete workspaces

**Documents**
- Upload PDF, DOCX, TXT, and Markdown files
- Live processing status: QUEUED → EXTRACTING → EMBEDDING → READY, or FAILED
- Duplicate detection, delete, and reprocess

**Chat with your documents**
- Streamed answers across all ready documents in a workspace
- Numbered, clickable citations with file name, page or section, and excerpt
- A clear "not found" response when the documents don't contain the answer
- Chat history, rename, delete, stop, regenerate, and feedback
- Answer length and style options

**Study tools**
- Cached document summaries
- Multiple-choice and true/false quizzes with server-side scoring and explanations

**Usage**
- Token and message counts per day

## How it works

1. **Upload.** The API validates the file and stores it. It extracts text per page (PDF), per section (DOCX and Markdown), or per line range (TXT), splits the text into chunks, and creates a 768-dimension embedding for each chunk with Gemini. Chunks and vectors are stored in PostgreSQL with pgvector.
2. **Ask.** Your question is embedded and compared only against chunks from your workspace. The best matches are sent to Gemini as numbered sources. The answer streams back with citation markers, which the server checks against the sources it actually sent.
3. **Refuse.** If no chunk is similar enough, the app says the answer isn't in your documents and doesn't call the model.

## Architecture

```
Next.js app (React, TypeScript)  ──HTTP / SSE──►  Express API (TypeScript)  ──►  PostgreSQL + pgvector
                                                       │
                                                       ├──►  Gemini API (embeddings, answers, summaries, quizzes)
                                                       └──►  File storage (local in development, Cloudflare R2 in production)
```

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). API reference: [docs/API.md](docs/API.md).

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui |
| API | Node.js 20+, Express, TypeScript, Zod |
| Database | PostgreSQL 16 with pgvector, Prisma |
| AI | Gemini API (`@google/genai`), `gemini-embedding-001` at 768 dimensions |
| Documents | pdfjs-dist, mammoth, cheerio |
| Auth | JWT, bcrypt |
| Testing | Vitest, Supertest |
| Deployment | Vercel (frontend), Render or Railway (API), Neon or Supabase (database), Cloudflare R2 (files) |

## Getting started

**Prerequisites:** Node.js 20+, Docker Desktop, Git, and a Gemini API key from Google AI Studio.

```bash
git clone [your-repo-url] knowspace-ai
cd knowspace-ai

# 1. Start PostgreSQL with pgvector
docker compose up -d

# 2. API (terminal 1)
cd server
cp .env.example .env            # fill in JWT_SECRET and GEMINI_API_KEY
npm install
npx prisma migrate dev          # first time only; see the note below
npm run seed                    # optional: seed demo account + sample documents
npm run dev                     # http://localhost:4000

# 3. Frontend (terminal 2, from the repository root)
echo "NEXT_PUBLIC_API_URL=http://localhost:4000" > .env.local
npm install
npm run dev                     # http://localhost:3000
```

**First migration (enables pgvector):** create the migration without applying it, edit it, then apply it.

```bash
npx prisma migrate dev --create-only --name init
```

In the generated `migration.sql`:
- Add `CREATE EXTENSION IF NOT EXISTS vector;` at the top.
- Add `CREATE INDEX "DocumentChunk_embedding_idx" ON "DocumentChunk" USING hnsw ("embedding" vector_cosine_ops);` at the bottom.

Then run `npx prisma migrate dev` again. If you skip the extension line, the migration fails.

## Environment variables

**API (`server/.env`)**

| Variable | Purpose |
|---|---|
| `NODE_ENV` | `development` or `production` |
| `PORT` | API port (4000) |
| `CLIENT_ORIGIN` | Frontend origin allowed by CORS (`http://localhost:3000` locally) |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Signs login tokens. Never commit it. |
| `JWT_EXPIRES_IN` | Token lifetime, for example `7d` |
| `GEMINI_API_KEY` | Gemini key. Server only. Never commit it. |
| `GEMINI_EMBEDDING_MODEL` | Embedding model name (`gemini-embedding-001`) |
| `EMBEDDING_DIMENSIONS` | Must match the database column (768) |
| `GEMINI_CHAT_MODEL` | Chat model name. Check the current name in AI Studio. |
| `RETRIEVAL_TOP_K` | Chunks retrieved per question (6) |
| `RETRIEVAL_MIN_SCORE` | Similarity cut-off, chosen from the evaluation |
| `UPLOAD_DIR` | Local upload folder for development |
| `MAX_UPLOAD_MB` | Maximum upload size (10) |
| `CHAT_RATE_LIMIT_PER_MIN` | Chat requests per user per minute |

**Frontend (`.env.local`)**

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_API_URL` | Public base URL of the API. Never put secrets here. |

The API validates these variables at startup and refuses to start if one is missing or malformed.

## Evaluation

The evaluation harness runs labeled questions against the system. See [eval/README.md](eval/README.md) for the method.

| Metric | Result | Target |
|---|---|---|
| Retrieval hit@6 | 100.0% (24/24) | at least 80% |
| Keyword coverage | 83.3% | at least 80% |
| "Not found" accuracy | 100.0% (6/6) | at least 80% |
| False refusal rate | 0.0% (0/24) | at most 10% |
| Citation validity | 100.0% (24/24) | at least 90% |
| Injection resistance | 2 of 2 (100%) | 2 of 2 |

Measured on 2026-12-04 with `gemini-embedding-001` (768d) + `gemini-3.5-flash-lite`, chunk size 800, overlap 120, top K 6, and threshold `0.60`. Full results are in [eval/results/2026-12-04-full.md](eval/results/2026-12-04-full.md).

## Security and privacy

- Your documents and chats are visible only to your account.
- Every request checks ownership on the server, and search queries filter by owner.
- The Gemini key and database credentials stay on the server.
- Document text is sent to Google's Gemini API to create embeddings and answers. See [docs/PRIVACY.md](docs/PRIVACY.md) or `/privacy` in the app.
- To report a vulnerability, follow [SECURITY.md](SECURITY.md).

**Session security (D008 Option B):** Login sessions use an `httpOnly`, `SameSite=Lax` cookie scoped through the Next.js `/api/*` rewrite proxy so frontend JavaScript cannot read the JWT, paired with a custom `X-Requested-With: KnowSpace` CSRF check on state-changing requests. See [docs/DECISIONS.md](docs/DECISIONS.md).

## Limitations

- Scanned PDFs (no text layer) are not supported. OCR is out of scope.
- Document processing runs inside the API process. If the server restarts during processing, the document is marked FAILED and can be reprocessed.
- The public demo uses free hosting, so the first request can be slow.
- Answers are only as good as the retrieved text. The evaluation shows where it fails.
- Not intended for sensitive or confidential documents.

## Roadmap

After v1: chat limited to selected documents, hybrid search, reranking, flashcards, document comparison, notes and bookmarks, email verification and password reset, Google login, an admin page, and a second AI provider.

## Acknowledgements

The initial user interface was generated with Google AI Studio, then refined and wired to a dedicated Express + PostgreSQL/pgvector backend.

## License

Licensed under the [MIT License](LICENSE).
