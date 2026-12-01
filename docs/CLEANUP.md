# UI Cleanup Log (`chore/ui-cleanup`)

## Before (Baseline)

- **Build (`npm run build`):** Passed (23 routes compiled).
- **Dev server route check:** All 16 routes returned `HTTP 200` with no `"Application error"` or `"Unhandled Runtime Error"`.

| Route | HTTP Status | Application error | Unhandled Runtime Error |
|---|---|---|---|
| `/` | 200 | No | No |
| `/workspaces` | 200 | No | No |
| `/workspaces/ws-product` | 200 | No | No |
| `/documents` | 200 | No | No |
| `/documents/doc-market-research` | 200 | No | No |
| `/history` | 200 | No | No |
| `/notes` | 200 | No | No |
| `/search` | 200 | No | No |
| `/ai-tools` | 200 | No | No |
| `/ai-tools/summarizer` | 200 | No | No |
| `/ai-tools/quiz` | 200 | No | No |
| `/ai-tools/flashcards` | 200 | No | No |
| `/ai-tools/compare` | 200 | No | No |
| `/settings/ai` | 200 | No | No |
| `/settings/account` | 200 | No | No |
| `/settings/usage` | 200 | No | No |

### `npx knip` Summary (Read-Only)

- **Unused files (6):** `hooks/use-mobile.ts`, `lib/utils.ts`, and 4 `server/src/*` M0 skeleton files.
- **Unused dependencies (5):** `@hookform/resolvers`, `class-variance-authority`, `clsx`, `react-markdown`, `tailwind-merge` (note: `clsx` and `tailwind-merge` are imported by `lib/utils.ts`; `react-markdown` is kept for M6).
- **Unused devDependencies (3):** `@tailwindcss/typography`, `firebase-tools`, `tw-animate-css` (`@tailwindcss/typography` and `tw-animate-css` are CSS plugins).
- **Unlisted dependencies (1):** `postcss-load-config` (`postcss.config.mjs`).
- **Unused exports (1):** `ALLOWED_MODELS` (`lib/gemini.ts:3`).
- **Unused exported types (4):** `BreadcrumbItem` (`components/AppShell.tsx:31`), `DocumentTable`, `QuizQuestion`, `FlashcardItem` (`lib/types.ts`).

---

## Prototype AI Importers (Phase 3)

- `lib/gemini.ts:1` — imported `@google/genai` (`GoogleGenAI`)
- `app/api/ai/chat/route.ts:2-3` — imported `@google/genai` and `@/lib/gemini`
- `app/api/ai/compare/route.ts:2-3` — imported `@google/genai` and `@/lib/gemini`
- `app/api/ai/flashcards/route.ts:2-3` — imported `@google/genai` and `@/lib/gemini`
- `app/api/ai/quiz/route.ts:2-3` — imported `@google/genai` and `@/lib/gemini`
- `app/api/ai/summarize/route.ts:2-3` — imported `@google/genai` and `@/lib/gemini`
- `app/documents/[id]/page.tsx:219` — `fetch('/api/ai/chat', ...)`
- `app/ai-tools/summarizer/page.tsx:54` — `fetch('/api/ai/summarize', ...)`
- `app/ai-tools/quiz/page.tsx:60` — `fetch('/api/ai/quiz', ...)`
- `app/ai-tools/flashcards/page.tsx:73` — `fetch('/api/ai/flashcards', ...)`
- `app/ai-tools/compare/page.tsx:34` — `fetch('/api/ai/compare', ...)`

---

## After (Verification)

- **Build (`npm run build`):** Passed (18 routes compiled; 5 `/api/ai/*` routes removed).
- **Lint (`npm run lint`):** Passed (`0` errors).
- **Browser check:** Not run in interactive browser; verified via `Invoke-WebRequest` against `npm run dev` on all 16 routes.
- **Expected differences:**
  - `/documents/doc-market-research`, `/ai-tools/summarizer`, `/ai-tools/quiz`, `/ai-tools/flashcards`, and `/ai-tools/compare` render `"This feature is not available yet."` (`components/AiUnavailable.tsx`) instead of calling `/api/ai/*` or showing seed AI output.
  - `/ai-tools` hides the Flashcards and Document Comparison cards (`FEATURES.flashcards`, `FEATURES.compare` = `false`).
  - Sidebar, topbar search button, profile dropdown, and `SettingsSubNav` hide Notes, Search, and AI Settings (`FEATURES.notes`, `FEATURES.search`, `FEATURES.aiSettings` = `false`).

| Route | HTTP Status | Application error | Unhandled Runtime Error | AI Unavailable Shown |
|---|---|---|---|---|
| `/` | 200 | No | No | N/A |
| `/workspaces` | 200 | No | No | N/A |
| `/workspaces/ws-product` | 200 | No | No | N/A |
| `/documents` | 200 | No | No | N/A |
| `/documents/doc-market-research` | 200 | No | No | Yes |
| `/history` | 200 | No | No | N/A |
| `/notes` | 200 | No | No | N/A |
| `/search` | 200 | No | No | N/A |
| `/ai-tools` | 200 | No | No | N/A |
| `/ai-tools/summarizer` | 200 | No | No | Yes |
| `/ai-tools/quiz` | 200 | No | No | Yes |
| `/ai-tools/flashcards` | 200 | No | No | Yes |
| `/ai-tools/compare` | 200 | No | No | Yes |
| `/settings/ai` | 200 | No | No | N/A |
| `/settings/account` | 200 | No | No | N/A |
| `/settings/usage` | 200 | No | No | N/A |

---

## Cleanup Status Table

| Step | Status | Notes |
|---|---|---|
| Backup branch | Done | Tag `ai-studio-baseline` |
| Inspect structure | Done | `docs/AUDIT.md` |
| Demo data removal | Deferred | Workspaces in M2, documents in M3, chats in M5–M6, AI tools in M8 |
| Generated AI routes | Done | Phase 3 |
| Unused dependencies and components | Partial | Components only with proof |
| `localStorage` cleanup | Deferred | Per milestone |
| Organize API and utilities | Partial | API client added; existing files move when a milestone touches them |
| Verify UI | Done for this pass | Phase 5 |
