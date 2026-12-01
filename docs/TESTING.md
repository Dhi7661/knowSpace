# Testing

Run automated tests before each commit that touches server logic. Run the manual test script before each deployment.

## Automated tests

**Unit tests (Vitest)**

- Chunker: no chunk crosses a page or section boundary, overlap is present, and short chunks are dropped.
- Citation parser: drops `[n]` markers that don't match a sent source.
- Upload validator: rejects a `.exe` file, rejects a text file renamed to `.pdf`, and rejects files over the size limit.
- Locator builder: produces the right format for each file type.

**API integration tests (Supertest, test database)**

- Register and log in. Wrong password returns the generic error.
- Deleting a document removes its chunks and its stored file.
- Deleting a workspace cascades to its documents and chats.
- The ownership matrix below.

**Service tests (mocked Gemini client)**

- The not-found path makes no model call.
- Invalid quiz JSON triggers one retry, then a 502 response.

## Ownership test matrix

Create two accounts, A and B. Account A owns one of each resource. Every operation below, run as account B, must return **404**. Account A's data must not change.

| Resource | Operations to test as the non-owner |
|---|---|
| Workspace | GET, PATCH, DELETE, list documents, create chat, upload document |
| Document | GET, GET file, GET chunk, POST reprocess, DELETE, POST summary, POST quiz |
| Chat | GET messages, POST message, PATCH, DELETE |
| Message | POST feedback |
| Quiz | GET, POST attempt |

**Retrieval isolation test:** Upload the same document to both accounts. Ask the same question from account B. Every citation must point to account B's document ID. None may point to account A's.

**Storage test:** Try to download account A's file using its document ID as account B. The response must be 404, and no file bytes may be returned.

## Manual test script

Run before each deployment.

1. Register a new account.
2. Create a workspace.
3. Upload one file of each type. Watch the status change to READY.
4. Ask an answerable question. Click a citation and confirm the PDF opens on the right page.
5. Ask an unanswerable question and confirm the "not found" message.
6. Start an answer and press Stop. Confirm the partial answer is saved.
7. Regenerate an answer.
8. Give feedback on an answer.
9. Rename a chat, then delete it.
10. Delete a document. Confirm its citations no longer open.
11. Upload a broken file and confirm it's marked FAILED with a clear message. Then reprocess a failed document.
12. Generate a summary. Confirm that a second request returns the cached version.
13. Generate a quiz, take it, and confirm the score and explanations.
14. Log out. Create a second account and confirm it can't see the first account's data.

## Evaluation

The evaluation harness is separate from these tests. See [eval/README.md](../eval/README.md).
