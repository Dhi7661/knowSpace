# Security policy

## Reporting a vulnerability

Please don't open a public issue for a security problem.

Email **[your-email]** with the steps to reproduce, the affected route or file, and what you expected to happen. I aim to reply within [5] days.

This is a portfolio project and has not been professionally audited. The public demo should contain only sample documents. Don't upload sensitive or confidential files.

## Supported versions

Only the `main` branch and the deployed demo are maintained.

## Security design

- **Authentication:** Passwords are hashed with bcrypt (cost factor 12). Login tokens expire. Login errors are generic.
- **Authorization:** Every route that touches a workspace, document, chat, message, quiz, or file checks ownership on the server.
- **Uploads:** Files are checked by extension, MIME type, magic bytes, size, and page count. They are stored under random names and never served as static files. Downloads require authentication.
- **AI:** Gemini keys stay on the server. Retrieved document text is treated as untrusted data. The model has no tools and no database access.
- **Abuse limits:** Rate limits on login and chat. Upload size limits.
- **Headers and input:** helmet, a CORS allowlist, and Zod validation on every request body, parameter, and query.
- **Logging:** Logs contain request IDs, status codes, durations, and token counts. They never contain document text or full questions.

## Access control rules

These rules apply to every change. The tests in [docs/TESTING.md](docs/TESTING.md) check them.

1. Every query that reads or changes user data is scoped to its owner in the same query, through `Workspace.userId`. Never fetch rows first and filter them in application code.
2. Routes that receive a resource ID verify ownership before doing anything else, using the shared ownership helper in `server/src/middleware/`.
3. Return 404 for a resource the caller doesn't own. Don't return 403, because that reveals the resource exists.
4. A file's storage key comes from the database record. Never build a file path from request input.
5. Chunks, citations, and quiz answers are returned only to the owner of the document.
6. Gemini keys and other secrets never appear in frontend code, `NEXT_PUBLIC_*` variables, responses, or logs.

## Known limitations

- Login token storage is a trade-off. See decision D008 in [docs/DECISIONS.md](docs/DECISIONS.md).
- Stored files are encrypted at rest by the hosting provider. This application doesn't add its own encryption. Check each provider's documentation.
- The database and storage can be accessed by whoever controls the hosting accounts, including you.
- There is no admin role in v1, so no user can view another user's data through the app.
- Prompt injection risk is reduced, not eliminated. An injected instruction can still change an answer's wording.
