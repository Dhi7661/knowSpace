'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  GitCompareArrows,
  HelpCircle,
  Layers,
  Sparkles,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useKnowSpace } from '@/components/KnowSpaceProvider';
import { FEATURES } from '@/lib/features';

export default function AIToolsHubPage() {
  const { toolOutputs } = useKnowSpace();

  return (
    <AppShell breadcrumbs={[{ label: 'AI Tools' }]}>
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-outline-variant">
        <div>
          <h1 className="font-headline text-xl font-semibold text-on-surface tracking-tight">
            AI Tools
          </h1>
          <p className="text-sm text-on-surface-variant">
            Transform indexed documents into structured summaries, comparisons, quizzes, and study decks.
          </p>
        </div>
      </section>

      {/* Synthesis & analysis (7 / 5 asymmetric split) */}
      <section className="flex flex-col gap-3">
        <h2 className="font-headline text-sm font-semibold text-on-surface uppercase tracking-wide">
          Synthesis & analysis
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Document Summarizer (7 cols) */}
          <div className="lg:col-span-7 bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col justify-between gap-5">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="flex flex-col gap-1">
                <h3 className="font-headline text-base font-semibold text-on-surface">
                  Document Summarizer
                </h3>
                <p className="text-sm text-on-surface-variant text-pretty">
                  Synthesize single or multiple research files into concise overviews, key findings, or executive briefs with verified page citations.
                </p>
              </div>
            </div>
            <div className="pt-4 border-t border-outline-variant flex items-center justify-between gap-3">
              <span className="font-mono text-xs text-on-surface-variant">
                Multi-doc · 4 formats
              </span>
              <Link
                href="/ai-tools/summarizer"
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded bg-primary text-on-primary text-[13px] font-medium hover:bg-primary-hover whitespace-nowrap"
              >
                <span>Open summarizer</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {/* Document Comparison (5 cols) */}
          <div className="lg:col-span-5 bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col justify-between gap-5">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded bg-accent-tint border border-aged-brass text-on-accent flex items-center justify-center shrink-0">
                <GitCompareArrows className="w-5 h-5" />
              </div>
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-headline text-base font-semibold text-on-surface">
                    Document Comparison
                  </h3>
                  {!FEATURES.compare && (
                    <span className="px-2 py-0.5 rounded-sm bg-moss-tint border border-outline-variant font-mono text-[10px] uppercase text-on-surface-variant">
                      Coming soon
                    </span>
                  )}
                </div>
                <p className="text-sm text-on-surface-variant text-pretty">
                  Compare a baseline plan against actual results to surface metric deltas and key shifts.
                </p>
              </div>
            </div>
            <div className="pt-4 border-t border-outline-variant flex items-center justify-between gap-3">
              <span className="font-mono text-xs text-on-surface-variant">
                Delta matrix · 2 docs
              </span>
              {FEATURES.compare ? (
                <Link
                  href="/ai-tools/compare"
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded bg-surface border border-outline-variant text-on-surface text-[13px] font-medium hover:bg-moss-tint whitespace-nowrap"
                >
                  <span>Compare docs</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              ) : (
                <Link
                  href="/ai-tools/compare"
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded bg-surface border border-outline-variant text-on-surface-variant text-[13px] font-medium hover:bg-moss-tint whitespace-nowrap"
                >
                  <span>Coming soon</span>
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Study & recall */}
      <section className="flex flex-col gap-3">
        <h2 className="font-headline text-sm font-semibold text-on-surface uppercase tracking-wide">
          Study & recall
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Quiz Generator */}
          <div className="bg-surface-container border border-outline-variant rounded-md p-5 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded bg-moss-tint border border-outline-variant text-primary flex items-center justify-center shrink-0">
                <HelpCircle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="font-title text-sm font-semibold text-on-surface">
                  Quiz Generator
                </h3>
                <p className="text-xs text-on-surface-variant mt-0.5 text-pretty">
                  Test comprehension with page-anchored multiple choice and true/false assessments.
                </p>
              </div>
            </div>
            <Link
              href="/ai-tools/quiz"
              className="h-9 px-3.5 rounded border border-outline-variant bg-surface text-xs font-medium text-on-surface hover:bg-moss-tint inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>Create quiz</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Flashcards */}
          <div className="bg-surface-container border border-outline-variant rounded-md p-5 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded bg-moss-tint border border-outline-variant text-primary flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="font-title text-sm font-semibold text-on-surface">
                    Flashcards
                  </h3>
                  {!FEATURES.flashcards && (
                    <span className="px-2 py-0.5 rounded-sm bg-moss-tint border border-outline-variant font-mono text-[10px] uppercase text-on-surface-variant">
                      Coming soon
                    </span>
                  )}
                </div>
                <p className="text-xs text-on-surface-variant mt-0.5 text-pretty">
                  Generate active-recall decks and track concepts needing revision.
                </p>
              </div>
            </div>
            {FEATURES.flashcards ? (
              <Link
                href="/ai-tools/flashcards"
                className="h-9 px-3.5 rounded border border-outline-variant bg-surface text-xs font-medium text-on-surface hover:bg-moss-tint inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <span>Open deck</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            ) : (
              <Link
                href="/ai-tools/flashcards"
                className="h-9 px-3.5 rounded border border-outline-variant bg-surface text-xs font-medium text-on-surface-variant hover:bg-moss-tint inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <span>Coming soon</span>
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Recent Tool Outputs Table */}
      <section className="bg-surface-container border border-outline-variant rounded-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-outline-variant flex items-center justify-between">
          <h2 className="font-headline text-base font-semibold text-on-surface">
            Recent tool outputs
          </h2>
          <span className="font-mono text-xs text-on-surface-variant tabular-nums">
            {toolOutputs.length} saved
          </span>
        </div>

        <div className="divide-y divide-outline-variant">
          {toolOutputs.map((output) => (
            <Link
              key={output.id}
              href={output.href}
              className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-moss-tint transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="px-2 py-0.5 rounded-sm bg-accent-tint border border-aged-brass font-mono text-[11px] text-on-surface shrink-0">
                  {output.type}
                </span>
                <span className="text-sm font-medium text-on-surface truncate">
                  {output.title}
                </span>
              </div>
              <span className="font-mono text-xs text-on-surface-variant tabular-nums">
                {output.timestampLabel}
              </span>
            </Link>
          ))}
        </div>
      </section>
    </AppShell>
  );
}
