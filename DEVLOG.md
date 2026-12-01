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

- **Built:**
- **Broke:**
- **Learned:**

## M2: Workspaces and dashboard

- **Built:**
- **Broke:**
- **Learned:**

## M3: Upload and document library

- **Built:**
- **Broke:**
- **Learned:**

## M4: Ingestion pipeline

- **Built:**
- **Broke:**
- **Learned:**

## M5: RAG answering API

- **Built:**
- **Broke:**
- **Learned:**

## M6: Chat UI

- **Built:**
- **Broke:**
- **Learned:**

## M7: Citations and document viewer

- **Built:**
- **Broke:**
- **Learned:**

## M8: Summary and quiz

- **Built:**
- **Broke:**
- **Learned:**

## M9: Evaluation harness

- **Built:**
- **Broke:**
- **Learned:**

## M10: Hardening and tests

- **Built:**
- **Broke:**
- **Learned:**

## M11: Deployment and portfolio

- **Built:**
- **Broke:**
- **Learned:**
