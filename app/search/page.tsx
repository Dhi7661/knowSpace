'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowRight, FileSearch, FileText, FolderOpen, Loader2, Search } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useKnowSpace } from '@/components/KnowSpaceProvider';
import { ApiFoundDocumentMatch, findDocuments } from '@/lib/api/documents';
import { ApiError } from '@/lib/api/types';

const EXAMPLE_DESCRIPTIONS = [
  'Database B-tree indexes and O(log N) lookups',
  'Raft leader election and preventing split-brain',
  '800-character chunk size and 768-dimension embeddings',
  'HTTP 429 retry delay and idempotency handling',
];

function FindDocumentInner() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get('q') || '';
  const { workspaces } = useKnowSpace();

  const [query, setQuery] = useState(initialQuery);
  const [workspaceId, setWorkspaceId] = useState<string>('');
  const [matches, setMatches] = useState<ApiFoundDocumentMatch[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runSearch = useCallback(
    async (targetQuery: string, targetWorkspaceId: string) => {
      const trimmed = targetQuery.trim();
      if (trimmed.length < 3) {
        setError('Please enter at least 3 characters describing what is inside the document.');
        return;
      }

      setError(null);
      setIsSearching(true);
      try {
        const res = await findDocuments({
          query: trimmed,
          ...(targetWorkspaceId ? { workspaceId: targetWorkspaceId } : {}),
          limit: 8,
        });
        setMatches(res.matches);
        setHasSearched(true);
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to search documents right now. Please try again.'
        );
      } finally {
        setIsSearching(false);
      }
    },
    []
  );

  useEffect(() => {
    const trimmed = initialQuery.trim();
    if (trimmed.length < 3) return;
    let cancelled = false;
    findDocuments({ query: trimmed, limit: 8 })
      .then((res) => {
        if (cancelled) return;
        setMatches(res.matches);
        setHasSearched(true);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to search documents right now. Please try again.'
        );
      });
    return () => {
      cancelled = true;
    };
  }, [initialQuery]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(query, workspaceId);
  };

  return (
    <AppShell breadcrumbs={[{ label: 'Find Document' }]}>
      <section className="pb-4 border-b border-outline-variant">
        <h1 className="font-headline text-xl font-semibold text-on-surface tracking-tight flex items-center gap-2">
          <FileSearch className="w-5 h-5 text-primary" />
          <span>Find My Document</span>
        </h1>
        <p className="text-sm text-on-surface-variant mt-0.5">
          Forgot a file name or workspace? Describe any topic, detail, or phrase inside the file to locate it across all your workspaces.
        </p>
      </section>

      <form
        onSubmit={handleSubmit}
        className="bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-4"
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor="find-doc-query" className="text-xs font-medium text-on-surface-variant">
            What is inside the document?
          </label>
          <textarea
            id="find-doc-query"
            rows={3}
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. The report discussing CAP theorem, leader election, or why split-brain happens..."
            className="w-full p-3 rounded bg-surface border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-secondary resize-none"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs text-on-surface-variant">
            <span>Workspace:</span>
            <select
              aria-label="Filter search by workspace"
              value={workspaceId}
              onChange={(e) => setWorkspaceId(e.target.value)}
              className="h-9 px-3 rounded bg-surface border border-outline-variant text-xs text-on-surface focus:outline-none focus:border-secondary"
            >
              <option value="">All workspaces</option>
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name}
                </option>
              ))}
            </select>
          </label>

          <button
            type="submit"
            disabled={isSearching || query.trim().length < 3}
            className="inline-flex items-center justify-center gap-2 h-9 px-5 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-hover disabled:opacity-50"
          >
            {isSearching ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Searching...</span>
              </>
            ) : (
              <>
                <Search className="w-4 h-4" />
                <span>Find document</span>
              </>
            )}
          </button>
        </div>

        <div className="pt-3 border-t border-outline-variant flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-on-surface-variant mr-1">
            Try an example:
          </span>
          {EXAMPLE_DESCRIPTIONS.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => {
                setQuery(sample);
                void runSearch(sample, workspaceId);
              }}
              className="px-2.5 py-1 rounded-sm bg-surface border border-outline-variant text-[11px] text-on-surface hover:bg-moss-tint text-left"
            >
              {sample}
            </button>
          ))}
        </div>
      </form>

      {error && (
        <div className="p-3.5 rounded bg-error-container text-xs text-on-error-container">
          {error}
        </div>
      )}

      {isSearching ? (
        <div className="bg-surface-container border border-outline-variant rounded-md p-8 flex items-center justify-center gap-2.5 text-sm text-on-surface-variant">
          <Loader2 className="w-4 h-4 animate-spin text-primary" />
          <span>Searching across your indexed documents...</span>
        </div>
      ) : hasSearched && matches.length === 0 ? (
        <div className="bg-surface-container border border-outline-variant rounded-md p-8 text-center flex flex-col items-center gap-2">
          <p className="text-sm font-medium text-on-surface">
            No matching documents found
          </p>
          <p className="text-xs text-on-surface-variant max-w-md">
            Try describing another topic, keyword, or concept from the file, or switch Workspace back to &ldquo;All workspaces&rdquo;. Note that documents must finish indexing (`READY`) before they appear here.
          </p>
        </div>
      ) : matches.length > 0 ? (
        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-sm font-semibold text-on-surface uppercase tracking-wide">
              Matching documents
            </h2>
            <span className="font-mono text-xs text-on-surface-variant tabular-nums">
              {matches.length} found
            </span>
          </div>

          <div className="flex flex-col gap-3">
            {matches.map((doc) => {
              const primarySnippet = doc.snippets[0];
              const openHref = primarySnippet
                ? `/documents/${doc.documentId}?chunk=${encodeURIComponent(primarySnippet.chunkId)}${
                    primarySnippet.pageNumber ? `&page=${primarySnippet.pageNumber}` : ''
                  }`
                : `/documents/${doc.documentId}`;

              return (
                <article
                  key={doc.documentId}
                  className="bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-3 hover:border-secondary transition-colors"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <FileText className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <Link
                          href={openHref}
                          className="font-title text-base font-semibold text-on-surface hover:text-primary break-words"
                        >
                          {doc.originalFileName}
                        </Link>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-on-surface-variant">
                          <Link
                            href={`/workspaces/${doc.workspaceId}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-surface border border-outline-variant hover:text-on-surface"
                          >
                            <FolderOpen className="w-3 h-3" />
                            <span>{doc.workspaceName}</span>
                          </Link>
                          {doc.pageCount && (
                            <span className="font-mono text-[11px]">{doc.pageCount} pages</span>
                          )}
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded-sm bg-moss-tint text-on-surface">
                            {Math.round(doc.score * 100)}% match
                          </span>
                        </div>
                      </div>
                    </div>

                    <Link
                      href={openHref}
                      className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-hover shrink-0"
                    >
                      <span>Open document</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  {doc.snippets.length > 0 && (
                    <div className="flex flex-col gap-2 pt-2 border-t border-outline-variant">
                      {doc.snippets.map((snip) => (
                        <Link
                          key={snip.chunkId}
                          href={`/documents/${doc.documentId}?chunk=${encodeURIComponent(snip.chunkId)}${
                            snip.pageNumber ? `&page=${snip.pageNumber}` : ''
                          }`}
                          className="p-3 rounded bg-surface border border-outline-variant hover:border-secondary transition-colors flex flex-col gap-1"
                        >
                          <span className="font-mono text-[11px] font-medium text-primary">
                            {snip.locator}
                          </span>
                          <p className="text-xs text-on-surface-variant leading-relaxed line-clamp-3">
                            &ldquo;{snip.excerpt}&rdquo;
                          </p>
                        </Link>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      ) : null}
    </AppShell>
  );
}

export default function GlobalSearchPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-on-surface-variant">Loading Find Document...</div>}>
      <FindDocumentInner />
    </Suspense>
  );
}
