# M0 Code Audit

Read-only audit of the Google AI Studio generated codebase at tag `ai-studio-baseline` (`9d03f15`).

## Top 5 Highest-Priority Risks

1. **Prototype Next.js AI routes duplicate backend responsibility (`app/api/ai/*/route.ts`, `lib/gemini.ts`):** Five Next.js route handlers call `@google/genai` directly using `process.env.GEMINI_API_KEY` and `lib/gemini.ts` instead of `server/`. Per D002 and D009, all AI calls and business logic must move to `server/`. (Note: `GEMINI_API_KEY` is not in any `NEXT_PUBLIC_` variable or client bundle.)
2. **PDF and DOCX files are read as raw text in the browser (`components/UploadModal.tsx:164-171`):** Non-text files (`.pdf`, `.docx`, `.doc`) are read with `await file.text()` and scraped with an ASCII regex, producing garbled or placeholder text instead of real server-side extraction.
3. **All application state lives in `localStorage` + static demo data (`components/KnowSpaceProvider.tsx:38,180,201`, `lib/seed-data.ts`):** Workspaces, documents, chats, notes, bookmarks, usage, and settings are seeded from `lib/seed-data.ts` and persisted in `window.localStorage` (`knowspace_state_v1`) with no database or user isolation.
4. **No authentication, login/register screens, or workspace-chat route:** There are no `/login` or `/register` pages, no auth middleware, and no `/chats/:id` route (chat is embedded inside `app/documents/[id]/page.tsx`).
5. **Stretch features are exposed in primary navigation (`components/AppShell.tsx:64-86`, `app/ai-tools/page.tsx:85-91,142-148`):** Flashcards, Document Comparison, Notes & Bookmarks, and Search are live routes and linked in the sidebar/hub despite being deferred (D010).

---

## 1. `package.json`

- **Name:** `ai-studio-applet` (`package.json:2`)
- **Scripts (`package.json:5-11`):** `dev` (`next dev`), `build` (`next build`), `start` (`next start`), `lint` (`eslint .`), `clean` (`next clean`).
- **Key versions:**
  - `next`: `^15.4.9` (`package.json:20`)
  - `react` / `react-dom`: `^19.2.1` (`package.json:22-23`)
  - `typescript`: `5.9.3` (`package.json:38`)
- **Unused dependencies (no imports found in `app/`, `components/`, `lib/`, `hooks/`):**
  - `@hookform/resolvers` (`^5.2.1`, `package.json:14`)
  - `class-variance-authority` (`^0.7.1`, `package.json:16`)
  - `react-markdown` (`^10.1.0`, `package.json:24`) — will be used in M6
  - `firebase-tools` (`^15.0.0`, `package.json:35`) — unused devDependency
- **Vite / React Router:** None found.

---

## 2. Routes (`app/`)

All page routes read/write via `KnowSpaceProvider` (`localStorage` + `lib/seed-data.ts`). Five pages also call local Next.js `/api/ai/*` routes.

| File | Label |
|---|---|
| `app/layout.tsx` | UI-only (wraps app in `KnowSpaceProvider`) |
| `app/page.tsx` | Mock/demo data + `localStorage` |
| `app/workspaces/page.tsx` | Mock/demo data + `localStorage` |
| `app/workspaces/[id]/page.tsx` | Mock/demo data + `localStorage` |
| `app/documents/page.tsx` | Mock/demo data + `localStorage` |
| `app/documents/[id]/page.tsx` | Mock/demo data + `localStorage` + calls Next.js API (`/api/ai/chat` at line 218) |
| `app/ai-tools/page.tsx` | Mock/demo data + `localStorage` |
| `app/ai-tools/summarizer/page.tsx` | Mock/demo data + `localStorage` + calls Next.js API (`/api/ai/summarize` at line 54) |
| `app/ai-tools/quiz/page.tsx` | Mock/demo data + `localStorage` + calls Next.js API (`/api/ai/quiz` at line 60) |
| `app/ai-tools/flashcards/page.tsx` | Mock/demo data + `localStorage` + calls Next.js API (`/api/ai/flashcards` at line 73) |
| `app/ai-tools/compare/page.tsx` | Mock/demo data + `localStorage` + calls Next.js API (`/api/ai/compare` at line 34) |
| `app/history/page.tsx` | Mock/demo data + `localStorage` |
| `app/notes/page.tsx` | Mock/demo data + `localStorage` |
| `app/search/page.tsx` | Mock/demo data + `localStorage` |
| `app/settings/page.tsx` | UI-only (redirects to `/settings/ai` at line 4) |
| `app/settings/ai/page.tsx` | Mock/demo data + `localStorage` |
| `app/settings/account/page.tsx` | Mock/demo data + `localStorage` |
| `app/settings/usage/page.tsx` | Mock/demo data + `localStorage` |
| `app/api/ai/chat/route.ts` | Server API route (Next.js prototype calling Gemini) |
| `app/api/ai/compare/route.ts` | Server API route (Next.js prototype calling Gemini) |
| `app/api/ai/flashcards/route.ts` | Server API route (Next.js prototype calling Gemini) |
| `app/api/ai/quiz/route.ts` | Server API route (Next.js prototype calling Gemini) |
| `app/api/ai/summarize/route.ts` | Server API route (Next.js prototype calling Gemini) |

---

## 3. Gemini Usage & `process.env` Search

- **`@google/genai`:**
  - `package.json:13` — dependency declaration (`"@google/genai": "^3.6.1"`).
  - `lib/gemini.ts:1` — `import { GoogleGenAI } from '@google/genai'` (server-side helper).
  - `app/api/ai/chat/route.ts:2`, `compare/route.ts:2`, `flashcards/route.ts:2`, `quiz/route.ts:2`, `summarize/route.ts:2` — `import { Type } from '@google/genai'` (all run on the Next.js server).
- **`GoogleGenAI`:**
  - `lib/gemini.ts:11,18` — instantiated inside `getGeminiClient()`, called only from `app/api/ai/*/route.ts` (server).
- **`GEMINI_API_KEY`:**
  - `.env.example:1,4` — placeholder `"MY_GEMINI_API_KEY"`.
  - `lib/gemini.ts:12,15,30,35` — read via `process.env.GEMINI_API_KEY` on the server.
- **`process.env`:**
  - `lib/gemini.ts:12` (`process.env.GEMINI_API_KEY`, server).
  - `next.config.ts:27` (`process.env.DISABLE_HMR`, build/dev config).
- **Client exposure check:** No `NEXT_PUBLIC_` variables exist in the generated code, and no client component (`'use client'`) imports `lib/gemini.ts` or references `GEMINI_API_KEY`.

---

## 4. `localStorage` and `sessionStorage`

- `sessionStorage`: 0 matches across the repository.
- `localStorage`: Used exclusively in `components/KnowSpaceProvider.tsx` under key `knowspace_state_v1` (`line 38`):
  - `components/KnowSpaceProvider.tsx:180` — `window.localStorage.getItem(STORAGE_KEY)` on mount.
  - `components/KnowSpaceProvider.tsx:201` — `window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))` on state change.
  - `components/KnowSpaceProvider.tsx:745` — `window.localStorage.removeItem(STORAGE_KEY)` on workspace/account reset.
  - **Data stored:** `workspaces`, `documents` (including extracted `pages`), `chats`, `notes`, `bookmarks`, `summaryResult`, `quizSession`, `flashcardDecks`, `comparisonResult`, `toolOutputs`, `activities`, `aiSettings`, `accountSettings`, and `usage` (`components/KnowSpaceProvider.tsx:40-55`).

---

## 5. Demo Data

- `lib/seed-data.ts` exports 14 demo constants:
  - `INITIAL_WORKSPACES` (`line 18`)
  - `INITIAL_DOCUMENTS` (`line 95`)
  - `INITIAL_CHATS` (`line 482`)
  - `INITIAL_NOTES` (`line 665`)
  - `INITIAL_BOOKMARKS` (`line 721`)
  - `INITIAL_SUMMARY` (`line 748`)
  - `INITIAL_QUIZ` (`line 776`)
  - `INITIAL_FLASHCARD_DECKS` (`line 838`)
  - `INITIAL_COMPARISON` (`line 878`)
  - `INITIAL_TOOL_OUTPUTS` (`line 925`)
  - `INITIAL_ACTIVITIES` (`line 949`)
  - `INITIAL_AI_SETTINGS` (`line 979`)
  - `INITIAL_ACCOUNT_SETTINGS` (`line 989`)
  - `INITIAL_USAGE` (`line 999`)
- Consumed in `components/KnowSpaceProvider.tsx:21-36,147-162` as `DEFAULT_PERSISTED_STATE`.

---

## 6. Upload Code

- `components/UploadModal.tsx:119-193` handles file uploads and pasted text entirely in the browser:
  - `.txt`, `.md`, `.csv`, `.json` (`lines 157-163`): read via `await file.text()`.
  - **Flagged — PDF/DOCX read as raw text (`components/UploadModal.tsx:164-171`):** `.pdf`, `.docx`, and `.doc` files fall into the `else` branch, call `await file.text()`, and extract printable ASCII runs (`/[A-Za-z0-9 ,.;:!?'"()\-/%]{25,}/g`). Binary PDF/DOCX containers cannot be parsed this way.
  - No server upload, no magic-byte validation, no SHA-256 deduplication, and `status` is immediately set to `'Indexed'` (`lines 141,184`).

---

## 7. Screens Mapped to `docs/ARCHITECTURE.md`

| Generated Screen (`app/`) | Architecture Table Match | MVP Item | Milestone | Notes |
|---|---|---|---|---|
| `app/page.tsx` | Dashboard | 2 | M2 | Keep, connect to API |
| `app/workspaces/page.tsx`, `app/workspaces/[id]/page.tsx` | Workspaces | 2 | M2 | Keep, connect to API |
| `app/documents/page.tsx` | Documents | 3, 4 | M3 | Replace demo data & upload |
| `app/documents/[id]/page.tsx` | Document Reader + Chat interface | 6, 7, 8, 9, 10 | M5, M6, M7 | Combines reader and chat |
| `app/history/page.tsx` | History | 10 | M6 | Connect to chat list |
| `app/ai-tools/page.tsx`, `summarizer/`, `quiz/` | AI Tools | 11, 12 | M8 | Keep summary & quiz |
| `app/ai-tools/flashcards/`, `compare/` | AI Tools (Stretch) | none | none | Hide per D010 |
| `app/settings/account/page.tsx` | Settings | 1 | M1 | Keep account section |
| `app/settings/usage/page.tsx` | Usage | 13 | Unassigned | Exists under `/settings/usage` |
| `app/notes/page.tsx` | Notes and bookmarks | none | none | Stretch; hide/mark Coming soon |
| `app/search/page.tsx` | Search | none | none | Stretch; hide/mark Coming soon |
| `app/settings/page.tsx`, `app/settings/ai/page.tsx` | **Missing from table** | none | none | AI settings & redirect |
| *(missing)* `/login`, `/register`, `/chats/[id]`, `/usage` | Required by Plan §10.1 | 1, 6, 13 | M1, M6 | Not generated by AI Studio |

---

## 8. Stretch Features Visible in UI

- **Notes & Bookmarks:** Route `app/notes/page.tsx`; sidebar link `/notes` in `components/AppShell.tsx:70-74`.
- **Search:** Route `app/search/page.tsx` and modal `components/CommandSearchModal.tsx`; sidebar link `/search` in `components/AppShell.tsx:82-86`.
- **Flashcards:** Route `app/ai-tools/flashcards/page.tsx`; card link `/ai-tools/flashcards` in `app/ai-tools/page.tsx:142-148`.
- **Document Comparison:** Route `app/ai-tools/compare/page.tsx`; card link `/ai-tools/compare` in `app/ai-tools/page.tsx:85-91`.

---

## 9. Prototype / Gemini-Only Dependencies

- `@google/genai` (`package.json:13`) — used only by prototype Next.js routes `app/api/ai/*/route.ts` and `lib/gemini.ts`. Production Gemini calls belong in `server/`.
- `firebase-tools` (`package.json:35`) — AI Studio / Firebase deployment tooling, unused by the app.

---

## 10. Secrets Check

- Tracked-file search for `AIza`, `sk-`, and real keys: **0 matches**.
- `.env.example` (`lines 1-9`) contains only placeholders (`"MY_GEMINI_API_KEY"`, `"MY_APP_URL"`).
- `git log --all --name-only` shows **no committed `.env` or `.env.local` files** in history (`419e334`, `9d03f15`, `8cbdcb6`).
