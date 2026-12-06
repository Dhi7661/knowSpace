# Privacy

Last updated: 2026-12-06

This document summarizes what KnowSpace AI stores, who can see it, and what is sent to outside services (also served in-app at `/privacy`).

## Who can see your data

Only your account can see your documents, chats, quizzes, and usage. Other users can't.

Whoever runs the hosting accounts can access the database and stored files, as with any hosted application.

## What we store

- Your name, email address, and a bcrypt-hashed password
- Your workspaces, uploaded files, and the text extracted from them
- Chunks of text and their vector embeddings, used for search
- Your chats, the answers, citations, and feedback votes
- Quiz questions and your scores
- Token and message counts for the usage page

## What is sent to Google

To create embeddings, grounded answers, summaries, and quizzes, KnowSpace sends parts of your documents and your questions to Google's Gemini API. Google's terms for free and paid API use are different. Read Google's current terms before you upload anything important: https://ai.google.dev/gemini-api/terms.

## What we don't do

- We don't train our own models on your documents.
- We don't share your documents with other users.
- We don't sell your data.

## How long we keep it

Until you delete it. Deleting a document removes its file, extracted text, chunks, and embeddings. Deleting your account removes all of your data. Hosting provider backups expire per Neon / Backblaze B2 retention policies.

## Your controls

You can delete documents, chats, workspaces, and your account at any time from `/settings/account`.

## Public demo

The public demo is for testing with sample documents. Don't upload sensitive, personal, or confidential documents.
