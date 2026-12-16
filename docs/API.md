# API reference (v1 draft)

Base URL locally: `http://localhost:4000`. All routes are under `/api`.

This file mirrors section 9 of the build plan. When the routes exist, the server code is the source of truth. Update this file in the same commit as any route change.

## Conventions

- JSON in and out. Use multipart only for uploads.
- Auth (D008 Option B): Express issues an `httpOnly`, `SameSite=Lax` (`Secure` in production) cookie on register/login and clears it on logout. Browser requests go through `/api/*` (rewritten by Next.js to Express). State-changing requests (`POST`, `PATCH`, `PUT`, `DELETE`) require `X-Requested-With: KnowSpace`.
- Errors use one shape:

```json
{ "error": { "code": "NOT_FOUND", "message": "Document not found." } }
```

- Proposed error codes: `VALIDATION_ERROR`, `UNAUTHORIZED`, `NOT_FOUND`, `CONFLICT`, `UNSUPPORTED_FILE_TYPE`, `PAYLOAD_TOO_LARGE`, `RATE_LIMITED`, `AI_UNAVAILABLE`, `INTERNAL_ERROR`.
- A resource the caller doesn't own returns 404, not 403.
- Every request body, parameter, and query is validated with Zod. Unknown fields are rejected.

## Endpoints

| Method | Path | Body or params | Success | Notes |
|---|---|---|---|---|
| POST | `/api/auth/register` | name, email, password | 201 `{ user }` | Sets auth cookie; password minimum length 8 |
| POST | `/api/auth/login` | email, password | 200 `{ user }` | Sets auth cookie; same error for wrong email or password |
| POST | `/api/auth/logout` | none | 204 | Clears auth cookie |
| GET | `/api/auth/me` | none | 200 `{ user }` | |
| DELETE | `/api/auth/me` | none | 204 | Deletes the user and all their data and files |
| GET | `/api/workspaces` | none | 200 `{ workspaces }` | Includes document and chat counts |
| GET | `/api/workspaces/:id` | none | 200 `{ workspace }` | Owner only; 404 otherwise |
| POST | `/api/workspaces` | name, description? | 201 `{ workspace }` | |
| PATCH | `/api/workspaces/:id` | name?, description? | 200 `{ workspace }` | |
| DELETE | `/api/workspaces/:id` | none | 204 | Deletes documents, chats, and files |
| POST | `/api/workspaces/:id/documents` | multipart field `file` | 202 `{ document }` | 409 if the same hash exists in this workspace |
| GET | `/api/workspaces/:id/documents` | none | 200 `{ documents }` | Includes status |
| GET | `/api/documents` | none | 200 `{ documents }` | All documents owned by the caller |
| POST | `/api/documents/find` | query, workspaceId?, limit? | 200 `{ matches }` | Hybrid semantic + keyword search across owner's READY documents |
| GET | `/api/documents/:id` | none | 200 `{ document }` | Polled during processing |
| GET | `/api/documents/:id/file` | none | Binary stream | Authenticated download |
| GET | `/api/documents/:id/chunks` | none | 200 `{ chunks }` | Ordered chunks for the document viewer |
| GET | `/api/documents/:id/chunks/:chunkId` | none | 200 `{ chunk }` | Text and locator for the viewer |
| POST | `/api/documents/:id/reprocess` | none | 202 `{ document }` | Only when status is FAILED or READY |
| DELETE | `/api/documents/:id` | none | 204 | Deletes the file and all chunks |
| GET | `/api/workspaces/:id/chats` | none | 200 `{ chats }` | |
| POST | `/api/workspaces/:id/chats` | title? | 201 `{ chat }` | |
| PATCH | `/api/chats/:id` | title | 200 `{ chat }` | |
| DELETE | `/api/chats/:id` | none | 204 | |
| GET | `/api/chats/:id/messages` | none | 200 `{ messages }` | Messages include citations |
| POST | `/api/chats/:id/messages` | content, length, style, regenerate? | SSE stream | `regenerate: true` re-runs the last question and stores a new answer |
| POST | `/api/messages/:id/feedback` | value: 1 or -1 | 200 `{ message }` | |
| POST | `/api/documents/:id/summary` | refresh? | 200 `{ summary }` | Returns the cached summary unless `refresh` is true |
| POST | `/api/documents/:id/quizzes` | count, difficulty | 201 `{ quiz }` | Questions without answers |
| GET | `/api/quizzes/:id` | none | 200 `{ quiz }` | Questions without answers |
| POST | `/api/quizzes/:id/attempts` | answers | 200 `{ score, total, results }` | Results include the correct answer and explanation |
| GET | `/api/usage` | none | 200 `{ totals, byDay }` | From stored token counts |
| GET | `/api/health` | none | 200 `{ status: "ok" }` | |
| POST | `/api/p2p/rooms` | none | 201 `{ roomCode, pin, senderToken, expiresAt }` | Public ephemeral WebRTC signaling room (10-min TTL, rate-limited 30/15m) |
| POST | `/api/p2p/rooms/:code/join` | `{ pin }` | 200 `{ receiverToken, expiresAt }` | Public PIN verification; locks & deletes room after 5 failed attempts; 409 if occupied |
| GET | `/api/p2p/rooms/:code/events` | query `token` (+ optional `role`) | 200 SSE stream | Ephemeral signaling events (`ready`, `peer_joined`, `signal`, `room_closed`) |
| GET | `/api/p2p/rooms/:code/poll` | query `token` (+ optional `role`) | 200 `{ role, expiresAt, events }` | Short-lived JSON polling alternative returning queued signaling events |
| POST | `/api/p2p/rooms/:code/signal` | `{ token, type, payload }` | 204 | Relays encrypted SDP/ICE/relay_start messages to peer |
| POST | `/api/p2p/rooms/:code/relay` | JSON `{ token, kind, data, ... }` or binary `application/octet-stream` | 200/202 `{ queued }` | In-memory E2EE relay fallback (zero disk/DB, bounded backpressure queue) |
| DELETE | `/api/p2p/rooms/:code` | `{ token }` | 204 | Closes ephemeral P2P signaling room immediately |

## Chat stream (SSE)

`POST /api/chats/:id/messages` returns `text/event-stream`. Events arrive in this order:

```
event: sources
data: {"sources":[{"index":1,"documentId":"...","fileName":"DBMS_Notes.pdf","locator":"Page 24","chunkId":"...","excerpt":"first 300 characters..."}]}

event: token
data: {"text":"A primary key "}

event: done
data: {"messageId":"...","inputTokens":812,"outputTokens":164,"status":"COMPLETE"}

event: error
data: {"code":"AI_UNAVAILABLE","message":"The AI service is busy. Please try again."}
```

The `sources` event comes first, so the UI can show the source panel before the answer starts. The not-found path sends `sources` with an empty list, then `token` events containing the not-found message, then `done`.
