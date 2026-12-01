'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { GitCompareArrows } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useKnowSpace } from '@/components/KnowSpaceProvider';
import { ComparisonResult } from '@/lib/types';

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

  const handleCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    const docA = documents.find((d) => d.id === docAId);
    const docB = documents.find((d) => d.id === docBId);
    if (!docA || !docB || isComparing) return;

    setError(null);
    setIsComparing(true);

    try {
      const res = await fetch('/api/ai/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          docA,
          docB,
          model: aiSettings.defaultModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to compare documents.');
      }

      const result: ComparisonResult = {
        id: `cmp-${Date.now()}`,
        docAId: docA.id,
        docBId: docB.id,
        docATitle: docA.title,
        docBTitle: docB.title,
        overview: data.overview || '',
        similarities: Array.isArray(data.similarities) ? data.similarities : [],
        keyChanges: Array.isArray(data.keyChanges) ? data.keyChanges : [],
        findings: Array.isArray(data.findings) ? data.findings : [],
        references: Array.isArray(data.references) ? data.references : [],
      };
      setComparisonResult(result);
      recordToolRun(
        'Comparison',
        `${docA.title} vs ${docB.title}`,
        '/ai-tools/compare',
        `Compared ${docA.title} and ${docB.title}.`,
        `${result.findings.length} metrics`,
        'numeric'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to compare documents.');
    } finally {
      setIsComparing(false);
    }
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

      {/* Overview */}
      <section className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-headline text-base font-semibold text-on-surface">
            Overview of differences
          </h2>
          <span className="font-mono text-xs text-on-surface-variant">
            {comparisonResult.docATitle} vs {comparisonResult.docBTitle}
          </span>
        </div>
        <p className="text-[15px] leading-relaxed text-on-surface text-pretty">
          {comparisonResult.overview}
        </p>
      </section>

      {/* Side-by-Side Similarities & Key Changes */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-3">
          <h3 className="font-headline text-sm font-semibold text-on-surface uppercase tracking-wide">
            Similarities & shared themes
          </h3>
          <ul className="pl-4 list-disc flex flex-col gap-2 text-sm text-on-surface">
            {comparisonResult.similarities.map((item, idx) => (
              <li key={idx} className="text-pretty">
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-3">
          <h3 className="font-headline text-sm font-semibold text-on-surface uppercase tracking-wide">
            Key changes & divergences
          </h3>
          <ul className="pl-4 list-disc flex flex-col gap-2 text-sm text-on-surface">
            {comparisonResult.keyChanges.map((item, idx) => (
              <li key={idx} className="text-pretty">
                {item}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Findings Delta Matrix */}
      <section className="bg-surface-container border border-outline-variant rounded-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-outline-variant flex items-center justify-between">
          <h2 className="font-headline text-base font-semibold text-on-surface">
            Important findings matrix
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-high border-b border-outline-variant">
                <th className="px-5 py-2.5 text-[11px] font-medium text-on-surface-variant uppercase">
                  Metric / Topic
                </th>
                <th className="px-5 py-2.5 text-[11px] font-medium text-on-surface-variant uppercase">
                  {comparisonResult.docATitle}
                </th>
                <th className="px-5 py-2.5 text-[11px] font-medium text-on-surface-variant uppercase">
                  {comparisonResult.docBTitle}
                </th>
                <th className="px-5 py-2.5 text-[11px] font-medium text-on-surface-variant uppercase text-right">
                  Delta
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {comparisonResult.findings.map((row, idx) => (
                <tr key={idx} className="hover:bg-moss-tint transition-colors">
                  <td className="px-5 py-3 text-sm font-medium text-on-surface">
                    {row.metric}
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-on-surface-variant tabular-nums">
                    {row.valueA}
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-on-surface tabular-nums">
                    {row.valueB}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-sm font-mono text-xs tabular-nums ${
                        row.trend === 'positive'
                          ? 'bg-success-container text-on-success-container'
                          : row.trend === 'warning'
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-surface border border-outline-variant text-on-surface'
                      }`}
                    >
                      {row.delta}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {comparisonResult.references.length > 0 && (
          <div className="px-5 py-3 bg-surface-container-high border-t border-outline-variant flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-on-surface-variant">
              Source references:
            </span>
            {comparisonResult.references.map((ref, idx) => (
              <Link
                key={`${ref.documentId}-${idx}`}
                href={`/documents/${ref.documentId}?page=${ref.pageNumber}`}
                className="px-2 py-0.5 rounded-sm bg-accent-tint border border-aged-brass font-mono text-[11px] text-on-surface hover:bg-moss-tint"
              >
                {ref.documentTitle} · p. {ref.pageNumber}
              </Link>
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
