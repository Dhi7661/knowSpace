'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Check, Copy, NotebookPen, Sparkles } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useKnowSpace } from '@/components/KnowSpaceProvider';
import { SummaryResult } from '@/lib/types';

function SummarizerInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedDocId = searchParams.get('docId');

  const {
    documents,
    aiSettings,
    summaryResult,
    setSummaryResult,
    createNote,
    recordToolRun,
    showToast,
  } = useKnowSpace();

  const indexedDocs = documents.filter((d) => d.status === 'Indexed');

  const [selectedDocIds, setSelectedDocIds] = useState<string[]>(
    preselectedDocId ? [preselectedDocId] : ['doc-market-research']
  );
  const [length, setLength] = useState<'Concise' | 'Standard' | 'Detailed'>('Standard');
  const [summaryType, setSummaryType] = useState<
    'Quick overview' | 'Detailed summary' | 'Key points' | 'Executive summary'
  >('Executive summary');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const toggleDoc = (id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedDocIds.length === 0 || isGenerating) return;

    setError(null);
    setIsGenerating(true);

    try {
      const selectedDocs = documents.filter((d) => selectedDocIds.includes(d.id));
      const res = await fetch('/api/ai/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documents: selectedDocs,
          length,
          summaryType,
          model: aiSettings.defaultModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate summary.');
      }

      const pagesAnalyzed = selectedDocs.reduce((sum, d) => sum + d.pageCount, 0);
      const result: SummaryResult = {
        id: `sum-${Date.now()}`,
        documentIds: selectedDocs.map((d) => d.id),
        documentTitles: selectedDocs.map((d) => d.title),
        summaryType,
        length,
        generatedAt: 'Generated just now',
        pagesAnalyzed,
        overview: data.overview || '',
        mainFindings: Array.isArray(data.mainFindings) ? data.mainFindings : [],
        importantDetails: data.importantDetails || '',
        keyTakeaways: Array.isArray(data.keyTakeaways) ? data.keyTakeaways : [],
        references: Array.isArray(data.references) ? data.references : [],
      };
      setSummaryResult(result);
      recordToolRun(
        'Summary',
        `${selectedDocs[0]?.title || 'Documents'} — ${summaryType}`,
        '/ai-tools/summarizer',
        `Summary generated for ${selectedDocs.map((d) => d.title).join(', ')}.`,
        `${result.references.length || pagesAnalyzed} citations`,
        'citation'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to summarize documents.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopy = async () => {
    const text = [
      `${summaryResult.documentTitles.join(', ')} — ${summaryResult.summaryType}`,
      '',
      'Overview:',
      summaryResult.overview,
      '',
      'Main Findings:',
      ...summaryResult.mainFindings.map((f) => `- ${f}`),
      '',
      'Important Details:',
      summaryResult.importantDetails,
      '',
      'Key Takeaways:',
      ...summaryResult.keyTakeaways.map((k) => `- ${k}`),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      showToast('Summary copied to clipboard');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('Copy unavailable in this browser context', 'info');
    }
  };

  const handleSaveToNotes = () => {
    const firstDoc = documents.find((d) => d.id === summaryResult.documentIds[0]);
    const note = createNote({
      title: `${summaryResult.documentTitles[0] || 'Research'} — ${summaryResult.summaryType}`,
      workspaceId: firstDoc?.workspaceId,
      documentId: firstDoc?.id,
      tags: ['#summary', '#ai-tools'],
      heading: 'Executive overview',
      body: summaryResult.overview,
      bullets: summaryResult.mainFindings,
      footerNote: summaryResult.importantDetails,
    });
    router.push(`/notes?noteId=${note.id}`);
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
          Select one or more indexed documents and configure summary depth and structure.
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
              1. Select documents ({selectedDocIds.length})
            </span>
            <div className="border border-outline-variant rounded bg-surface divide-y divide-outline-variant max-h-56 overflow-y-auto">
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
                        {doc.fileType} · {doc.pageCount} pages
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-on-surface uppercase tracking-wide">
              2. Summary length
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['Concise', 'Standard', 'Detailed'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setLength(opt)}
                  className={`py-2 px-2 rounded text-xs font-medium border transition-colors ${
                    length === opt
                      ? 'bg-primary text-on-primary border-primary'
                      : 'bg-surface border-outline-variant text-on-surface hover:bg-moss-tint'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <label className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-on-surface uppercase tracking-wide">
              3. Summary type
            </span>
            <select
              value={summaryType}
              onChange={(e) =>
                setSummaryType(
                  e.target.value as
                    | 'Quick overview'
                    | 'Detailed summary'
                    | 'Key points'
                    | 'Executive summary'
                )
              }
              className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
            >
              <option value="Quick overview">Quick overview</option>
              <option value="Detailed summary">Detailed summary</option>
              <option value="Key points">Key points</option>
              <option value="Executive summary">Executive summary</option>
            </select>
          </label>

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
            <Sparkles className="w-4 h-4" />
            <span>{isGenerating ? 'Synthesizing summary...' : 'Generate summary'}</span>
          </button>
        </form>

        {/* Output Panel (8 cols) */}
        <section className="lg:col-span-8 bg-surface-container border border-outline-variant rounded-md overflow-hidden">
          <div className="px-6 py-4 border-b border-outline-variant flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-headline text-base font-semibold text-on-surface">
                {summaryResult.documentTitles.join(', ')}
              </h2>
              <p className="font-mono text-xs text-on-surface-variant tabular-nums">
                {summaryResult.summaryType} · {summaryResult.length} ·{' '}
                {summaryResult.pagesAnalyzed} pages analyzed · {summaryResult.generatedAt}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="h-8 px-3 rounded border border-outline-variant bg-surface text-xs font-medium text-on-surface hover:bg-moss-tint inline-flex items-center gap-1.5"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={handleSaveToNotes}
                className="h-8 px-3 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-hover inline-flex items-center gap-1.5"
              >
                <NotebookPen className="w-3.5 h-3.5" />
                <span>Save to Notes</span>
              </button>
            </div>
          </div>

          <div className="p-6 flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                Overview
              </h3>
              <p className="text-[15px] leading-relaxed text-on-surface text-pretty">
                {summaryResult.overview}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                Main findings
              </h3>
              <ul className="pl-5 list-disc flex flex-col gap-2 text-sm text-on-surface">
                {summaryResult.mainFindings.map((finding, idx) => (
                  <li key={idx} className="text-pretty leading-relaxed">
                    {finding}
                  </li>
                ))}
              </ul>
            </div>

            <div className="p-4 rounded bg-surface border border-outline-variant flex flex-col gap-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                Important details
              </h3>
              <p className="text-sm text-on-surface text-pretty leading-relaxed">
                {summaryResult.importantDetails}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                Key takeaways
              </h3>
              <ul className="pl-5 list-disc flex flex-col gap-1.5 text-sm text-on-surface">
                {summaryResult.keyTakeaways.map((tk, idx) => (
                  <li key={idx}>{tk}</li>
                ))}
              </ul>
            </div>

            {summaryResult.references.length > 0 && (
              <div className="pt-4 border-t border-outline-variant flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-on-surface-variant">
                  Source references:
                </span>
                {summaryResult.references.map((ref, idx) => (
                  <Link
                    key={`${ref.documentId}-${ref.pageNumber}-${idx}`}
                    href={`/documents/${ref.documentId}?page=${ref.pageNumber}`}
                    className="px-2 py-0.5 rounded-sm bg-accent-tint border border-aged-brass font-mono text-[11px] text-on-surface hover:bg-moss-tint"
                  >
                    {ref.documentTitle} · p. {ref.pageNumber}
                  </Link>
                ))}
              </div>
            )}
          </div>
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
