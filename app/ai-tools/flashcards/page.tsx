'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Layers } from 'lucide-react';
import { AppShell } from '@/components/AppShell';

export default function FlashcardsPage() {
  return (
    <AppShell
      breadcrumbs={[
        { label: 'AI Tools', href: '/ai-tools' },
        { label: 'Flashcards' },
      ]}
    >
      <section className="pb-4 border-b border-outline-variant flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-headline text-xl font-semibold text-on-surface tracking-tight">
              Flashcards
            </h1>
            <span className="px-2 py-0.5 rounded-sm bg-moss-tint border border-outline-variant font-mono text-[11px] uppercase text-on-surface-variant">
              Coming soon
            </span>
          </div>
          <p className="text-sm text-on-surface-variant mt-0.5">
            Build active-recall study decks anchored to exact document pages.
          </p>
        </div>
      </section>

      <div className="bg-surface-container border border-outline-variant rounded-md p-8 max-w-xl flex flex-col gap-3">
        <div className="w-10 h-10 rounded bg-moss-tint border border-outline-variant text-primary flex items-center justify-center">
          <Layers className="w-5 h-5" />
        </div>
        <h2 className="font-headline text-base font-semibold text-on-surface">
          Flashcard Decks are planned for a future release
        </h2>
        <p className="text-sm text-on-surface-variant leading-relaxed">
          Active-recall flashcard generation is on the v2 roadmap. You can generate cited quizzes
          and cached document summaries today from AI Tools or inside any workspace document.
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
