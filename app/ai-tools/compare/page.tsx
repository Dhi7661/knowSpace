'use client';

import React, { useState } from 'react';
import { GitCompareArrows } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { AiUnavailable } from '@/components/AiUnavailable';
import { useKnowSpace } from '@/components/KnowSpaceProvider';

export default function DocumentComparisonPage() {
  const {
    documents,
    aiSettings,
    comparisonResult,
    setComparisonResult,
    recordToolRun,
  } = useKnowSpace();

  const [docAId, setDocAId] = useState(comparisonResult.docAId || 'doc-q3-strategy');
  const [docBId, setDocBId] = useState(comparisonResult.docBId || 'doc-market-research');
  const [isComparing, setIsComparing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCompare = (e: React.FormEvent) => {
    e.preventDefault();
  };

  return (
    <AppShell
      breadcrumbs={[
        { label: 'AI Tools', href: '/ai-tools' },
        { label: 'Document Comparison' },
      ]}
    >
      <section className="pb-4 border-b border-outline-variant">
        <h1 className="font-headline text-xl font-semibold text-on-surface tracking-tight">
          Document Comparison
        </h1>
        <p className="text-sm text-on-surface-variant">
          Analyze similarities, strategic shifts, and quantitative deltas across two documents.
        </p>
      </section>

      {/* Selector Bar */}
      <form
        onSubmit={handleCompare}
        className="bg-surface-container border border-outline-variant rounded-md p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
      >
        <label className="md:col-span-4 flex flex-col gap-1.5">
          <span className="text-xs font-medium text-on-surface-variant">
            Baseline document (A)
          </span>
          <select
            value={docAId}
            onChange={(e) => setDocAId(e.target.value)}
            className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface"
          >
            {documents.map((doc) => (
              <option key={doc.id} value={doc.id}>
                {doc.title}
              </option>
            ))}
          </select>
        </label>

        <label className="md:col-span-4 flex flex-col gap-1.5">
          <span className="text-xs font-medium text-on-surface-variant">
            Comparison document (B)
          </span>
          <select
            value={docBId}
            onChange={(e) => setDocBId(e.target.value)}
            className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface"
          >
            {documents.map((doc) => (
              <option key={doc.id} value={doc.id}>
                {doc.title}
              </option>
            ))}
          </select>
        </label>

        <div className="md:col-span-4 flex justify-end">
          <button
            type="submit"
            disabled={isComparing || docAId === docBId}
            className="w-full md:w-auto h-9 px-5 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-hover disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <GitCompareArrows className="w-4 h-4" />
            <span>{isComparing ? 'Comparing...' : 'Compare documents'}</span>
          </button>
        </div>

        {docAId === docBId && (
          <p className="md:col-span-12 text-xs text-warning">
            Choose two different documents to run a comparison.
          </p>
        )}
        {error && (
          <p className="md:col-span-12 text-xs text-error">{error}</p>
        )}
      </form>

      <AiUnavailable />
    </AppShell>
  );
}
