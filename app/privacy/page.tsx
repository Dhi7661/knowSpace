import Link from 'next/link';
import { ArrowLeft, BookOpen, ShieldCheck } from 'lucide-react';

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-surface text-on-surface py-10 px-4">
      <div className="max-w-3xl mx-auto flex flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-on-surface-variant hover:text-on-surface"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to KnowSpace AI</span>
          </Link>
          <span className="font-mono text-[11px] text-on-surface-variant">
            Updated December 6, 2026
          </span>
        </div>

        <article className="bg-surface-container border border-outline-variant rounded-md p-6 sm:p-8 flex flex-col gap-6">
          <header className="flex items-start gap-3 border-b border-outline-variant pb-5">
            <div className="w-9 h-9 rounded bg-primary text-on-primary flex items-center justify-center shrink-0 mt-0.5">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-headline text-xl font-semibold text-on-surface">
                Privacy &amp; Data Handling
              </h1>
              <p className="text-xs text-on-surface-variant mt-1">
                What KnowSpace AI stores, how access is isolated, and what is sent to external AI services.
              </p>
            </div>
          </header>

          <section className="flex flex-col gap-2">
            <h2 className="font-headline text-sm font-semibold text-on-surface flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-primary" />
              <span>Who can see your data</span>
            </h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Only your account can access your workspaces, documents, chats, quizzes, and usage records.
              All queries and vector retrieval checks filter by workspace owner on the server.
              As with any hosted application, infrastructure operators for the database and file bucket
              can inspect hosted storage at the platform level.
            </p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="font-headline text-sm font-semibold text-on-surface">
              What we store
            </h2>
            <ul className="list-disc pl-5 text-sm text-on-surface-variant space-y-1">
              <li>Your name, email address, and a bcrypt-hashed password.</li>
              <li>Your workspaces, uploaded files, and extracted text.</li>
              <li>Document text chunks and 768-dimension vector embeddings used for citation retrieval.</li>
              <li>Your chat prompts, streamed answers, feedback votes, and verified citations.</li>
              <li>Generated document summaries, quiz questions, and quiz attempt scores.</li>
              <li>Daily token and message counts shown on the Usage Overview page.</li>
            </ul>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="font-headline text-sm font-semibold text-on-surface">
              What is sent to Google Gemini
            </h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              To build embeddings, grounded chat answers, summaries, and quizzes, KnowSpace AI sends
              extracted document text and your questions to Google&apos;s Gemini API from the backend server.
              Review{' '}
              <a
                href="https://ai.google.dev/gemini-api/terms"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline hover:text-primary-hover"
              >
                Google&apos;s Gemini API Terms of Service
              </a>{' '}
              for how free-tier and paid API payloads are handled before uploading sensitive material.
            </p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="font-headline text-sm font-semibold text-on-surface">
              What we don&apos;t do
            </h2>
            <ul className="list-disc pl-5 text-sm text-on-surface-variant space-y-1">
              <li>We do not train custom models on your documents.</li>
              <li>We do not share your documents or citations across user accounts.</li>
              <li>We do not sell personal or workspace data.</li>
            </ul>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="font-headline text-sm font-semibold text-on-surface">
              Retention and your controls
            </h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Data stays stored until you delete it. Deleting a document removes the stored file,
              extracted chunks, and vector embeddings. You can delete individual documents, chats,
              workspaces, or your entire account at any time from{' '}
              <Link href="/settings/account" className="text-primary underline hover:text-primary-hover">
                Account Settings
              </Link>
              .
            </p>
          </section>

          <section className="rounded bg-surface border border-outline-variant p-4 flex flex-col gap-1.5">
            <h2 className="font-headline text-sm font-semibold text-on-surface">
              Public Demo Notice
            </h2>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              This public deployment and the shared demo account (<code>demo@knowspace.app</code>) are
              for evaluation with sample documents. Do not upload sensitive, personal, or confidential files.
            </p>
          </section>
        </article>
      </div>
    </div>
  );
}

