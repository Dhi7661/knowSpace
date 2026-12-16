# Architecture

## Overview

KnowSpace AI has three running parts and two external services.

- **Next.js app** (repository root): pages, layouts, and UI. Calls the API. Holds no secrets.
- **Express API** (`server/`): authentication, authorization, database access, uploads, extraction, chunking, embeddings, retrieval, AI calls, and usage. Owns all business logic.
- **PostgreSQL with pgvector:** relational data and vector search.
- **Gemini API** (external): embeddings, answers, summaries, and quizzes. Called only by the API.
- **File storage** (external in production): local disk in development, Cloudflare R2 in production.

```
Browser
  │
  ▼
Next.js app (React, TypeScript)
  │  fetch and SSE to the API base URL
  ▼
Express API (server/)
  ├── middleware: auth, ownership, validation, rate limits, upload checks
  ├── modules: auth, workspaces, documents, ingestion, chat, tools, usage
  ├── ai: Gemini client and prompts
  └── storage adapter ──► local disk (dev) / R2 (prod)
  │
  ▼
PostgreSQL + pgvector
```

## Where code belongs

| Concern | Location | Not allowed here |
|---|---|---|
| Pages, layouts, UI components | `app/`, `components/` | Database queries, Gemini calls, file parsing |
| API client and shared types | `lib/` | Secrets |
| Routes, validation, auth | `server/src/modules/*/routes.ts`, `server/src/middleware/` | Skipping ownership checks |
| Business logic | `server/src/modules/*/service.ts` | Duplicating logic in Next.js route handlers |
| Extraction and chunking | `server/src/modules/ingestion/` | Running in the browser |
| Retrieval and prompts | `server/src/modules/chat/`, `server/src/ai/` | Giving the model database access |
| Schema and migrations | `server/prisma/` | Editing applied migrations |

Next.js route handlers are for frontend-specific needs only, such as a rewrite or a server component fetch. Don't duplicate core API logic in them. See decision D002.

## Request flows

### Upload and processing

1. The client sends the file to `POST /api/workspaces/:id/documents`.
2. The API checks authentication, ownership, file type, size, and SHA-256 hash.
3. The API stores the file, creates a Document with status QUEUED, and returns 202.
4. The worker runs: EXTRACTING, then chunking, then EMBEDDING in batches, then inserting chunks and vectors, then READY. Any error sets FAILED with a message.
5. The client polls the document until it's READY or FAILED.

### Asking a question

1. The client sends the question to `POST /api/chats/:id/messages`. The response is an SSE stream.
2. The API saves the user message.
3. The question is embedded with the RETRIEVAL_QUERY task type. A vector search returns the top K chunks from READY documents in this workspace, filtered by owner.
4. If no chunk passes `RETRIEVAL_MIN_SCORE`, the API sends the not-found message and stops. The model is not called.
5. Otherwise the API builds the prompt: system rules, style and length, the last six messages (text only), numbered sources, and the question.
6. The API sends a `sources` event, then streams `token` events from Gemini.
7. The API parses `[n]` markers, keeps only the ones that match a sent source, saves the message and its citations, and sends `done`.
8. If the client disconnects, the API aborts the Gemini call and saves the partial answer with status STOPPED.

## Frontend-to-API connection

- The Next.js app calls the API through one client in `lib/`.
- The client builds URLs from `NEXT_PUBLIC_API_URL`, which contains only a public base URL.
- How auth cookies reach the API is an open decision (D008). The recommended option sends `/api/*` through a Next.js rewrite, so the browser sees one origin.

## Existing UI mapping

These rows are based on the screen list in the AI Studio project summary. Check each row against the repository before you change it.

| Generated screen | Action | MVP item | Milestone |
|---|---|---|---|
| Dashboard | Keep. Connect to the API. | 2 | M2 |
| Workspaces | Keep. Connect to the API. | 2 | M2 |
| Documents (library and upload) | Keep. Replace demo data and the upload logic. | 3, 4 | M3 |
| Document Reader | Keep. Connect to chunks and the PDF page. | 8 | M7 |
| Chat interface | Keep. Connect to the streaming endpoint. | 6, 7, 9, 10 | M5, M6 |
| History | Keep. Connect to the chat list. | 10 | M6 |
| AI Tools | Keep summary and quiz. Hide flashcards and comparison. | 11, 12 | M8 |
| Settings | Keep the account section (profile, delete account). | 1 | M1 |
| Usage | Build from the generated Settings or a new page. | 13 | Not assigned in plan v1.1 |
| Notes and bookmarks | Hide or mark "Coming soon". Stretch. | none | none |
| Search (Find Document) | Enabled (`/search`). Hybrid vector + keyword discovery across user workspaces (`POST /api/documents/find`). | Post-v1 | Post-M11 |

## Known limitations

- Processing runs inside the API process. A restart during processing marks the document FAILED. The user can reprocess it.
- The design assumes one API instance. Multiple instances would need a shared queue (see D006).
