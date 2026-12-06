'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, GitCompareArrows } from 'lucide-react';
import { AppShell } from '@/components/AppShell';

export default function DocumentComparisonPage() {
  return (
    <AppShell
      breadcrumbs={[
        { label: 'AI Tools', href: '/ai-tools' },
        { label: 'Document Comparison' },
      ]}
    >
      <section className="pb-4 border-b border-outline-variant flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-headline text-xl font-semibold text-on-surface tracking-tight">
              Document Comparison
            </h1>
            <span className="px-2 py-0.5 rounded-sm bg-moss-tint border border-outline-variant font-mono text-[11px] uppercase text-on-surface-variant">
              Coming soon
            </span>
          </div>
          <p className="text-sm text-on-surface-variant mt-0.5">
            Analyze similarities, strategic shifts, and quantitative deltas across two documents.
          </p>
        </div>
      </section>

      <div className="bg-surface-container border border-outline-variant rounded-md p-8 max-w-xl flex flex-col gap-3">
        <div className="w-10 h-10 rounded bg-accent-tint border border-aged-brass text-on-accent flex items-center justify-center">
          <GitCompareArrows className="w-5 h-5" />
        </div>
        <h2 className="font-headline text-base font-semibold text-on-surface">
          Document Comparison is planned for a future release
        </h2>
        <p className="text-sm text-on-surface-variant leading-relaxed">
          Multi-document delta analysis is on the v2 roadmap. In the meantime, you can use
          workspace-wide Citation Chat, Document Summarizer, and Quiz Generator across your uploaded files.
        </p>
        <div className="pt-2">
          <Link
            href="/ai-tools"
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded border border-outline-variant bg-surface text-xs font-medium text-on-surface hover:bg-moss-tint"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to AI Tools</span>
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
