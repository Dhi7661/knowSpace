# AGENTS.md

Instructions for AI coding assistants working in this repository. Read this before making changes. Human contributors should follow it too.

## Project

KnowSpace AI: chat with your own documents, with numbered citations. Build plan: `KnowSpace-AI-Build-Plan-Nextjs-v1_1.md` (version 1.1). Current milestone: [M11].

## Stack (don't change without updating docs/DECISIONS.md)

- **Frontend:** Next.js App Router, React, TypeScript, Tailwind CSS, shadcn/ui. Lives at the repository root in `app/`, `components/`, and `lib/`.
- **API:** Node.js 20+, Express, TypeScript, Zod, in `server/`.
- **Database:** PostgreSQL 16 with pgvector. Prisma for schema and migrations. Raw SQL for vector columns.
- **AI:** Gemini through `@google/genai`. Server only.
- **Auth:** JWT and bcrypt. Token storage is pending decision D008.

## Rules

1. Read `docs/ARCHITECTURE.md` and the access control rules in `SECURITY.md` before changing any route or query.
2. Business logic, database access, file parsing, and AI calls belong in `server/`. Don't add them to Next.js route handlers, pages, or components.
3. Never reference `GEMINI_API_KEY`, `JWT_SECRET`, or `DATABASE_URL` in frontend code, `NEXT_PUBLIC_*` variables, responses, or logs.
4. Keep the existing UI. Change components only to call the API client in `lib/`. Don't restyle or rename screens unless asked.
5. Remove demo data and `localStorage` persistence only after the replacement endpoint works.
6. Don't build Stretch features (flashcards, comparison, notes, bookmarks, search, email verification, Google login) unless the current milestone asks for them. Hide them or mark them "Coming soon". Don't delete them.
7. Every new protected route needs authentication, an ownership check, Zod validation of params and body, and at least one test showing another user gets 404 (see `docs/TESTING.md`).
8. Schema changes go through Prisma migrations. Never edit a migration that has been applied. The first migration must enable the `vector` extension before any table uses it.
9. Prompts live in `server/src/ai/prompts/`. Any prompt change gets a new version entry in `docs/PROMPTS.md`.
10. Don't add a dependency without a reason, and note it in DEVLOG.md.
11. Never commit `.env` files, `storage/`, uploaded files, or real API keys.
12. Work on one milestone at a time (plan section 15). Keep changes inside its Definition of Done.
13. If a model name, SDK method, limit, or price is unverified, leave a `TODO(verify):` comment with a note. Don't guess.
14. Before removing code from the generated AI Studio project, create a branch or tag so the original is recoverable. Ask first if the code is part of a screen the user wants to keep.

## Commands

```bash
npm install && npm run dev                # frontend, repository root, http://localhost:3000
cd server && npm install && npm run dev  # API, http://localhost:4000
cd server && npm test                     # automated tests
cd server && npx prisma migrate dev       # apply migrations
```

## Definition of done

- Tests pass.
- The change matches the current milestone's Definition of Done.
- DEVLOG.md has an entry for the milestone.
- No secrets are committed.
