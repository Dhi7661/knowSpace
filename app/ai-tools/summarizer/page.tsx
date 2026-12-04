'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import { Check, Copy, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useKnowSpace } from '@/components/KnowSpaceProvider';
import { ApiSummaryResponse, generateDocumentSummary } from '@/lib/api/tools';

function SummarizerInner() {
  const searchParams = useSearchParams();
  const preselectedDocId = searchParams.get('docId');

  const {
    documents,
    documentsLoading,
    recordToolRun,
    showToast,
  } = useKnowSpace();

  const indexedDocs = useMemo(
    () =>
      documents.filter(
        (d) => d.status === 'READY' || d.status === 'Indexed'
      ),
    [documents]
  );

  const [selectionOverride, setSelectionOverride] = useState<string[] | null>(null);
  const selectedDocIds = useMemo(() => {
    if (selectionOverride !== null) return selectionOverride;
    if (preselectedDocId && indexedDocs.some((d) => d.id === preselectedDocId)) {
      return [preselectedDocId];
    }
    return indexedDocs[0] ? [indexedDocs[0].id] : [];
  }, [selectionOverride, preselectedDocId, indexedDocs]);

  const [summaries, setSummaries] = useState<ApiSummaryResponse[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const toggleDoc = (id: string) => {
    const base = selectedDocIds;
    setSelectionOverride(
      base.includes(id) ? base.filter((item) => item !== id) : [...base, id]
    );
  };

  const runSummaryGeneration = async (docIds: string[], refresh = false) => {
    if (docIds.length === 0 || isGenerating) return;
    setError(null);
    setIsGenerating(true);
    try {
      const results = await Promise.all(
        docIds.map((id) => generateDocumentSummary(id, refresh))
      );
      setSummaries(results);
      for (const res of results) {
        recordToolRun(
          'Summary',
          `${res.fileName} summary`,
          `/ai-tools/summarizer?docId=${res.documentId}`,
          res.cached ? 'Loaded cached summary' : 'Generated study summary',
          res.cached ? 'Cached' : 'Fresh'
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to generate summary. Please try again.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    void runSummaryGeneration(selectedDocIds, false);
  };

  const handleCopy = async (item: ApiSummaryResponse) => {
    try {
      await navigator.clipboard.writeText(`# ${item.fileName}\n\n${item.summary}`);
      setCopiedId(item.documentId);
      showToast('Summary copied to clipboard');
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === item.documentId ? null : curr));
      }, 2000);
    } catch {
      showToast('Copy unavailable in this browser context', 'info');
    }
  };

  return (
    <AppShell
      breadcrumbs={[
        { label: 'AI Tools', href: '/ai-tools' },
        { label: 'Document Summarizer' },
      ]}
    >
      <section className="pb-4 border-b border-outline-variant">
        <h1 className="font-headline text-xl font-semibold text-on-surface tracking-tight">
          Document Summarizer
        </h1>
        <p className="text-sm text-on-surface-variant">
          Generate cached study summaries, key concepts, and definitions from your indexed documents.
        </p>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Configuration Panel (4 cols) */}
        <form
          onSubmit={handleGenerate}
          className="lg:col-span-4 bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-5"
        >
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-on-surface uppercase tracking-wide">
              Select documents ({selectedDocIds.length})
            </span>
            {documentsLoading && indexedDocs.length === 0 ? (
              <p className="text-xs text-on-surface-variant py-4">Loading documents...</p>
            ) : indexedDocs.length === 0 ? (
              <div className="p-3 rounded border border-outline-variant bg-surface text-xs text-on-surface-variant flex flex-col gap-2">
                <span>No READY documents available yet.</span>
                <Link href="/documents" className="text-primary font-medium hover:underline">
                  Upload or check documents
                </Link>
              </div>
            ) : (
              <div className="border border-outline-variant rounded bg-surface divide-y divide-outline-variant max-h-64 overflow-y-auto">
                {indexedDocs.map((doc) => {
                  const checked = selectedDocIds.includes(doc.id);
                  return (
                    <label
                      key={doc.id}
                      className="px-3 py-2.5 flex items-center gap-2.5 cursor-pointer hover:bg-moss-tint"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDoc(doc.id)}
                        className="rounded border-outline text-primary focus:ring-secondary"
                      />
                      <div className="min-w-0 flex-1">
                        <span className="text-xs font-medium text-on-surface block truncate">
                          {doc.title}
                        </span>
                        <span className="font-mono text-[11px] text-on-surface-variant">
                          {doc.fileType}
                          {doc.pageCount > 0 ? ` · ${doc.pageCount} pages` : ''}
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {error && (
            <div className="p-3 rounded bg-error-container text-xs text-on-error-container">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={selectedDocIds.length === 0 || isGenerating}
            className="h-10 px-4 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-hover disabled:opacity-50 inline-flex items-center justify-center gap-2"
          >
            {isGenerating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{isGenerating ? 'Synthesizing summary...' : 'Generate summary'}</span>
          </button>
        </form>

        {/* Output Panel (8 cols) */}
        <section className="lg:col-span-8 flex flex-col gap-4">
          {isGenerating ? (
            <div className="bg-surface-container border border-outline-variant rounded-md p-8 flex items-center justify-center gap-2 text-sm text-on-surface-variant">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Reading indexed passages and generating study summary...</span>
            </div>
          ) : summaries.length === 0 ? (
            <div className="bg-surface-container border border-outline-variant rounded-md p-8 text-center flex flex-col items-center gap-2">
              <Sparkles className="w-6 h-6 text-primary" />
              <h2 className="font-headline text-base font-semibold text-on-surface">
                Ready to summarize
              </h2>
              <p className="text-xs text-on-surface-variant max-w-md">
                Select one or more READY documents on the left and click Generate summary. Summaries are saved so reopening returns the cached version instantly.
              </p>
            </div>
          ) : (
            summaries.map((item) => (
              <article
                key={item.documentId}
                className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-outline-variant">
                  <div className="flex items-center gap-2 min-w-0">
                    <h2 className="font-headline text-base font-semibold text-on-surface truncate">
                      {item.fileName}
                    </h2>
                    <span className="px-2 py-0.5 rounded bg-moss-tint border border-outline-variant font-mono text-[10px] text-on-surface-variant">
                      {item.cached ? 'Cached' : 'Generated'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={() => void runSummaryGeneration([item.documentId], true)}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded border border-outline-variant bg-surface text-xs font-medium text-on-surface hover:bg-moss-tint disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Refresh</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopy(item)}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded border border-outline-variant bg-surface text-xs font-medium text-on-surface hover:bg-moss-tint"
                    >
                      {copiedId === item.documentId ? (
                        <Check className="w-3.5 h-3.5 text-success" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === item.documentId ? 'Copied' : 'Copy'}</span>
                    </button>
                    <Link
                      href={`/documents/${item.documentId}`}
                      className="inline-flex items-center h-8 px-2.5 rounded border border-outline-variant bg-surface text-xs font-medium text-primary hover:bg-moss-tint"
                    >
                      Open
                    </Link>
                  </div>
                </div>

                <div className="text-sm leading-relaxed text-on-surface space-y-2.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-1 [&_strong]:font-semibold">
                  <ReactMarkdown>{item.summary}</ReactMarkdown>
                </div>
              </article>
            ))
          )}
        </section>
      </div>
    </AppShell>
  );
}

export default function DocumentSummarizerPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-on-surface-variant">Loading summarizer...</div>}>
      <SummarizerInner />
    </Suspense>
  );
}
