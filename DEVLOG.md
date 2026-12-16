# Development log

Record three things per milestone: what you built, what broke, and what you learned. Keep each entry short and specific. These entries are good material for interviews.

Record technical decisions in [docs/DECISIONS.md](docs/DECISIONS.md), not here.

---

## Planning and audit (2026-12-01)

- **Built:** Build plan v1.1 (Next.js + Express + PostgreSQL + pgvector). Documentation set: README, SECURITY, AGENTS, and the docs/ and eval/ folders.
- **Broke:** Nothing yet.
- **Learned:** [fill in]

---

## M0: Setup and audit

- **Built:** Audited AI Studio generated code (`docs/AUDIT.md`), scaffolded `server/` Express + TypeScript API (`express`, `cors`, `helmet`, `dotenv`, `zod`, `tsx`, `vitest`, `supertest`) with Zod env validation and `GET /api/health`, and added `docker-compose.yml` for Postgres 16 + pgvector.
- **Broke:** Nothing in app code; `chore/docs` was initially unmerged on `main` and fast-forwarded before tagging `ai-studio-baseline`.
- **Learned:** All five generated AI routes run on Next.js server routes, while PDF/DOCX uploads are currently read as raw text in `UploadModal.tsx`.

## M1: Auth and database

- **Built:** Prisma schema and initial migration (`20261201141515_init` with `CREATE EXTENSION IF NOT EXISTS vector` and HNSW index on `DocumentChunk.embedding`); Express auth routes (`/api/auth/register`, `login`, `logout`, `me`, `DELETE /me`) with `httpOnly` `SameSite=Lax` cookies, CSRF header check (`X-Requested-With: KnowSpace`), `express-rate-limit`, and Zod validation; Next.js `/api/*` rewrite, `AuthProvider` route protection, `/login`, `/register`, logout, and account deletion. Added `server/` deps (`@prisma/client`, `prisma`, `bcryptjs`, `cookie-parser`, `express-rate-limit`, `jsonwebtoken`) for ORM, password hashing, cookie parsing, rate limiting, and JWT signing.
- **Broke:** Local Windows PostgreSQL occupied port `5432`, causing `P1000` auth errors when Prisma connected to `localhost:5432` instead of the Docker `pgvector` container.
- **Learned:** Remapping Docker Postgres to port `5433` in `docker-compose.yml` isolates it cleanly from host Postgres; Next.js `rewrites()` keeps browser auth on one origin for `httpOnly` cookies.

## M2: Workspaces and dashboard

- **Built:** Shared workspace ownership helper (`server/src/middleware/ownership.ts`) returning 404 for non-owners, strict `validateParams` + `validateBody` Zod validation, workspace CRUD endpoints (`GET/POST /api/workspaces`, `GET/PATCH/DELETE /api/workspaces/:id`) with document/chat counts, `lib/api/workspaces.ts`, and wired Dashboard + Workspaces pages (create, list, rename, delete) to the live API while removing `INITIAL_WORKSPACES` and `localStorage` workspace persistence.
- **Broke:** `@types/express` v5 types `req.params.id` as `string | string[]`, which initially broke `tsc` on route handlers.
- **Learned:** Reading the verified `req.workspace!.id` attached by `requireWorkspaceOwner` keeps route handlers type-safe and guarantees ownership was checked first.

## M3: Upload and document library

- **Built:** Upload validation (`server/src/modules/documents/validator.ts`) checking extension, MIME type, magic bytes (`%PDF-`, `PK`, plain text), size limit, and SHA-256 hash; `StorageAdapter` (`LocalStorageAdapter` + `S3StorageAdapter` for Backblaze B2 per D012); `requireDocumentOwner` middleware (`404` for non-owners); document API routes (`POST /api/workspaces/:id/documents`, `GET /api/workspaces/:id/documents`, `GET /api/documents`, `GET /api/documents/:id`, `GET /api/documents/:id/file`, `DELETE /api/documents/:id`) plus file cleanup on workspace/account delete; unit + Supertest integration tests; wired `UploadModal`, `DocumentLibraryPage`, and `KnowSpaceProvider` (with 3s polling for `QUEUED`/`EXTRACTING`/`EMBEDDING`) and removed `INITIAL_DOCUMENTS` and `localStorage` document persistence. Added `server/` deps `multer` (multipart upload handling) and `@aws-sdk/client-s3` (S3-compatible Backblaze B2 object storage).
- **Broke:** Root `apiFetch` initially sent `Content-Type: application/json` for `FormData` bodies, which would break multipart boundary headers.
- **Learned:** Skipping `Content-Type` when `body instanceof FormData` lets the browser generate the exact multipart boundary automatically.

## M4: Ingestion pipeline

- **Built:** Format extractors (`server/src/modules/ingestion/extractors.ts`) using `pdfjs-dist` (per-page locators, running header/footer stripping, 300-page limit, `< 50` char scanned-PDF detection), `mammoth` + `cheerio` (DOCX headings), Markdown headings, and TXT line ranges; page/section-aware chunker (`chunker.ts`, ~800 chars, ~120 overlap, `< 40` dropped, max 1,500); batched Gemini `gemini-embedding-001` client (`server/src/ai/embeddings.ts`, 768 dims, 50/batch, 4-attempt exponential backoff); single-concurrency in-process queue + startup recovery (`queue.ts`, `worker.ts`) storing chunks + vectors transactionally via `$executeRaw`; `POST /api/documents/:id/reprocess` and frontend `Retry` wiring (`reprocessDocument`). Added `server/` deps `pdfjs-dist`, `mammoth`, `cheerio`, and `@google/genai`.
- **Broke:** `new Function('return import(...)')` failed inside Vitest's VM (`A dynamic import callback was not specified`), and `pdfjs-dist@6` targets Node `>=22.13.0`.
- **Learned:** Standard `await import('pdfjs-dist/legacy/build/pdf.mjs')` works in both Vitest and Node 22+ CommonJS (`require(esm)`), and pinning `"engines": { "node": ">=22.13.0" }` keeps CI and Render aligned.

## M5: RAG answering API

- **Built:** Owner-scoped chat and message ownership middleware (`requireChatOwner`, `requireMessageOwner`, 404 for non-owners); chat CRUD and history routes (`GET/POST /api/workspaces/:id/chats`, `PATCH/DELETE /api/chats/:id`, `GET /api/chats/:id/messages`, `POST /api/messages/:id/feedback`); scoped pgvector cosine retrieval (`server/src/modules/chat/retrieval.ts`) filtering by `userId`, `workspaceId`, and `READY` documents with short follow-up expansion (`< 6` words) and `RETRIEVAL_MIN_SCORE` threshold; prompt builder with delimiter tag escaping (`server/src/ai/prompts/chat.ts`); streaming Gemini chat adapter (`server/src/ai/chat.ts`) and SSE `POST /api/chats/:id/messages` endpoint supporting `NOT_FOUND` short-circuiting, `[n]` citation validation/persistence, `regenerate`, rate limiting, and `STOPPED` persistence on client abort. Also hardened M4 chunk inserts (50-row batches, `\u0000` stripping) and Gemini `429` `retryDelay` pacing.
- **Broke:** Initial M5 `createApp` refactor accidentally duplicated `const embeddings` in `server/src/index.ts`, caught by `tsc`. Using `req.on('close')` on a `POST` SSE route can fire when the body finishes rather than on client disconnect.
- **Learned:** Watching `res.on('close')` before `res.writableEnded` reliably detects mid-stream client aborts to cancel upstream Gemini generation and persist `STOPPED` partial answers; buffering only the first few characters of the stream lets the server intercept literal `NOT_FOUND` responses cleanly without delaying normal token streaming.

## M6: Chat UI

- **Built:** Typed chat and SSE streaming client (`lib/api/chat.ts`) consuming `sources`, `token`, `done`, and `error` events with `AbortController`; Markdown + clickable `[n]` citation chip renderer (`components/ChatMessageBody.tsx`) using `react-markdown`; wired `KnowSpaceProvider` (`chats` fetched per workspace, live message loading, create/rename/delete chat API calls) and removed `INITIAL_CHATS` / `localStorage` chat persistence; wired `app/documents/[id]/page.tsx` (chat switcher, rename/delete/new chat, style/length options, document vs workspace scope toggle, streaming display, Stop abort handling, Copy, Regenerate, 👍/👎 feedback, neutral `NOT_FOUND` state, and citation reference card) and `app/history/page.tsx`.
- **Broke:** React 19's `react-hooks/set-state-in-effect` rule flagged calling `setMessagesLoading(true)` synchronously inside `useEffect`, and `exhaustive-deps` flagged calling `refreshChatsForWorkspaces` from the user-load effect.
- **Learned:** Deriving loading state from `!activeThread.loaded && !activeMessagesError` and keying error state by `chatId` eliminates synchronous `setState` inside `useEffect` and prevents stale error banners when switching chats.

## M7: Citations and document viewer

- **Built:** Owner-scoped chunk viewer endpoints (`GET /api/documents/:id/chunks` and `GET /api/documents/:id/chunks/:chunkId`) with 404 non-owner checks and integration tests; `listDocumentChunks` / `getDocumentChunk` in `lib/api/documents.ts`; M7 Document Viewer in `app/documents/[id]/page.tsx` featuring an embedded PDF view (`#page=N`) with PDF/Text mode toggle, structured chunk/page reader for DOCX/MD/TXT, `?chunk=` deep-linking, plain warm highlight background (`#cited-chunk`) for cited passages, and click-to-open + `×` dismiss behavior for the Source Reference Card (removing sticky `defaultCitation`).
- **Broke:** Previously `defaultCitation` kept the last-used citation card pinned permanently at the bottom of the chat even on subsequent unrelated or `NOT_FOUND` turns.
- **Learned:** Opening the citation card only on explicit `[n]` / `Sources:` clicks (and keying chunk highlights by `documentId` + `chunkId`) keeps the chat uncluttered while letting both PDF `#page=` anchors and extracted text viewers jump cleanly to cited passages.

## M8: Summary and quiz

- **Built:** Map-reduce document summary service (`POST /api/documents/:id/summary`, 20k-char chunk grouping, cached in `Document.summary` unless `refresh: true`), quiz generator (`POST /api/documents/:id/quizzes`, Zod + locator validation with 1 automatic error-feedback retry and `502` on double failure), quiz retrieval (`GET /api/quizzes/:id`, omitting `answer`/`explanation`), server-side scoring (`POST /api/quizzes/:id/attempts`, persisting `QuizAttempt`), `requireQuizOwner` (404 for non-owners), prompts in `server/src/ai/prompts/tools.ts`, unit/integration tests (`server/src/modules/tools/tools.test.ts`), and wired `app/ai-tools/summarizer/page.tsx` and `app/ai-tools/quiz/page.tsx` via `lib/api/tools.ts`.
- **Broke:** Extending `ChatModelClient` with `generateText` required updating test mocks in `chat.test.ts` and `app.ts`; case-sensitive `accent` comparison would mark lowercase `"true"` wrong against `"True"`.
- **Learned:** Using `sensitivity: 'base'` for grading and stripping optional markdown fences around JSON before Zod parsing keeps server-side quiz generation and scoring resilient without weakening schema strictness.

## M9: Evaluation harness

- **Built:** Four original sample docs in `eval/sample-docs/` (`relational-databases.md`, `distributed-systems.md`, `rag-architecture.md` with prompt-injection block, `software-testing.txt`), 30-item labeled `eval/dataset.json` (12 answerable, 6 multi_document, 4 comparison, 6 unanswerable, 2 injection), and `eval/run-eval.ts` supporting `--mode retrieval` and `--mode full` with dated Markdown reports in `eval/results/`.
- **Broke:** An initial `--mode full` run stopped at `q006` due to a transient Gemini `503 UNAVAILABLE` spike before adding exponential backoff for `503` in `eval/run-eval.ts`; 6 questions missed exact literal keyword strings when `Simple` style paraphrased identifiers (`O(log N)` vs LaTeX `$O(\log N)$`, `"write overhead"` vs `"extra work"`, `"userId"`, `"escaping"`).
- **Learned:** Live retrieval separated groundable questions (min `0.6622`) from unanswerable questions (max `0.5317`) cleanly, calibrating `RETRIEVAL_MIN_SCORE=0.60` (100% hit@6, 100% NOT_FOUND accuracy, 0% false refusals, 100% citation validity, 100% injection resistance, 83.3% keyword coverage); manual faithfulness audit showed 0 fabricated document claims across 10 answers while noticing `Simple` style adds brief un-sourced technical term definitions.

## M10: Hardening and tests

- **Built:** Added structured HTTP request logging + sanitized `X-Request-Id` (`server/src/middleware/requestLogger.ts`), strict `Origin` allowlist callback for `cors` in `server/src/app.ts`, `Cache-Control: private, no-store` on `GET /api/documents/:id/file`, `express-rate-limit` (`429 RATE_LIMITED`) on `POST /api/documents/:id/summary` and `POST /api/documents/:id/quizzes`, and `server/src/modules/security/hardening.test.ts` covering `helmet`, `X-Request-Id`, CORS allowlist, CSRF 403, 401 checks, identical-document two-account vector retrieval isolation, non-owner `/reprocess` 404, and rate limits (`15` Vitest files / `68` tests passing).
- **Broke:** Passing a static string to `cors({ origin })` still echoed the configured `clientOrigin` when an unknown `Origin` header was sent, and client-side `superagent` rejected newline characters in test headers before sending.
- **Learned:** Using an explicit allowlist function in `cors` omits `Access-Control-Allow-Origin` cleanly for disallowed or absent origins while validating header injection in `requestLogger` with HTTP-safe characters.

## M11: Deployment and portfolio

- **Built:** Added public `/privacy` page (`app/privacy/page.tsx`) accessible to signed-in and guest visitors via `AuthProvider`, one-click demo sign-in (`demo@knowspace.app`) on `/login`, dismissible public demo + privacy notice banner in `components/AppShell.tsx`, idempotent demo seeder (`server/src/seed.ts`, `npm run seed`, auto-run on production boot) loading `eval/sample-docs` plus a 2-page PDF (`knowspace-overview.pdf`), `LICENSE` (MIT), finalized `docs/PRIVACY.md` + `README.md`, protected `GET /api/usage` backend endpoint, `PdfCanvasViewer` (`pdfjs-dist` added to frontend `package.json` for smooth no-reload PDF page jumping + zoom), workspace `...` document actions menu, `Shared` toggle/tabs cleanup, and `"Coming soon"` states on Stretch AI tools.
- **Broke:** Keeping `/privacy` inside `PUBLIC_ROUTES` alone would have redirected logged-in users back to `/` in `AuthProvider`.
- **Learned:** Separating `GUEST_ONLY_ROUTES` (`/login`, `/register`) from `PUBLIC_ROUTES` (`/login`, `/register`, `/privacy`) lets both authenticated and unauthenticated visitors read `/privacy` cleanly.

## Direct P2P Document Share

- **Built:** Added public `/share` page (`app/share/page.tsx`) + `lib/p2p.ts` + ephemeral Express signaling endpoints (`/api/p2p/*` in `server/src/modules/p2p/`) so anyone (signed in or guest) can transfer files directly desktop-to-desktop or desktop-to-mobile over WebRTC DataChannels with client-side AES-256-GCM encryption (`#k=` fragment never sent to server), 6-digit PIN gating (5-attempt lockout), SHA-256 verification, and locally generated QR codes. Added `qrcode` (`+ @types/qrcode`) to root `package.json` for offline-capable QR generation in the browser.
- **Broke:** Generating QR codes with a third-party image URL would expose the `#k=` decryption key fragment in HTTP referrers/URLs.
- **Learned:** Rendering the QR code locally in-browser via `qrcode.toDataURL()` keeps the `#k=` secret key completely on-device while supporting fast mobile handoff over local Wi-Fi or hotspot.
