'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { SettingsSubNav } from '@/components/SettingsSubNav';
import { useKnowSpace } from '@/components/KnowSpaceProvider';
import { ActivityGlyph } from '@/components/WorkspaceIcon';

export default function UsageOverviewPage() {
  const { usage, workspaces, activities } = useKnowSpace();

  const workspaceBreakdown = useMemo(() => {
    if (usage.byWorkspace && usage.byWorkspace.length > 0) {
      return usage.byWorkspace;
    }
    return workspaces.map((ws) => ({
      workspaceId: ws.id,
      name: ws.name,
      storageMb: ws.storageMb,
      documentCount: ws.documentCount ?? 0,
    }));
  }, [usage.byWorkspace, workspaces]);

  const totalStorageMb = useMemo(() => {
    if (typeof usage.storageMb === 'number') {
      return usage.storageMb;
    }
    return workspaceBreakdown.reduce((sum, w) => sum + w.storageMb, 0);
  }, [usage.storageMb, workspaceBreakdown]);

  const totalStorageGb = (totalStorageMb / 1024).toFixed(2);
  const totalTokens = (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0);
  const maxDailyCount = Math.max(
    1,
    ...usage.dailyQuestions.map((d) => d.count)
  );

  return (
    <AppShell
      breadcrumbs={[
        { label: 'Settings', href: '/settings/ai' },
        { label: 'Usage Overview' },
      ]}
    >
      <section className="flex flex-col gap-3">
        <div>
          <h1 className="font-headline text-xl font-semibold text-on-surface tracking-tight">
            Settings
          </h1>
          <p className="text-sm text-on-surface-variant">
            Monitor query volume, indexed document storage, and AI tool activity across workspaces.
          </p>
        </div>
        <SettingsSubNav />
      </section>

      {/* 4-Metric Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-1">
          <span className="text-xs font-medium text-on-surface-variant">
            Total questions asked
          </span>
          <span className="font-headline text-2xl font-semibold text-on-surface tabular-nums">
            {usage.totalQuestionsAsked.toLocaleString()}
          </span>
          <span className="font-mono text-[11px] text-success">
            {usage.totalQuestionsDelta}
          </span>
        </div>

        <div className="bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-1">
          <span className="text-xs font-medium text-on-surface-variant">
            Documents uploaded
          </span>
          <span className="font-headline text-2xl font-semibold text-on-surface tabular-nums">
            {usage.documentsUploaded}
          </span>
          <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
            {usage.pagesIndexed} pages indexed
          </span>
        </div>

        <div className="bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-1">
          <span className="text-xs font-medium text-on-surface-variant">Storage used</span>
          <span className="font-headline text-2xl font-semibold text-on-surface tabular-nums">
            {totalStorageGb} GB
          </span>
          <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
            of 5.00 GB quota
          </span>
        </div>

        <div className="bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-1">
          <span className="text-xs font-medium text-on-surface-variant">AI tool runs</span>
          <span className="font-headline text-2xl font-semibold text-on-surface tabular-nums">
            {usage.aiToolRuns}
          </span>
          <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
            {usage.summariesCount} summaries · {usage.quizzesCount} quizzes
            {totalTokens > 0 ? ` · ${totalTokens.toLocaleString()} tokens` : ''}
          </span>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* 7-Day Query Activity Bar Chart (7 cols) */}
        <section className="lg:col-span-7 bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-5">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-base font-semibold text-on-surface">
              7-Day Query Activity
            </h2>
            <span className="font-mono text-xs text-on-surface-variant">
              Questions per day
            </span>
          </div>

          <div className="h-48 flex items-end justify-between gap-3 pt-4 border-b border-outline-variant pb-2">
            {usage.dailyQuestions.length === 0 ? (
              <div className="w-full h-full flex items-center justify-center text-xs text-on-surface-variant">
                No questions asked in the last 7 days.
              </div>
            ) : (
              usage.dailyQuestions.map((item, idx) => {
                const heightPct = Math.max(8, Math.round((item.count / maxDailyCount) * 100));
                return (
                  <div
                    key={`${item.day}-${idx}`}
                    className="flex-1 flex flex-col items-center justify-end gap-2 h-full"
                  >
                    <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                      {item.count}
                    </span>
                    <div className="w-full max-w-[40px] flex-1 flex items-end">
                      <div
                        className="w-full rounded-t bg-primary hover:bg-primary-hover transition-all"
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="font-mono text-[11px] text-on-surface">
                      {item.day}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Storage by Workspace (5 cols) */}
        <section className="lg:col-span-5 bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-4">
          <h2 className="font-headline text-base font-semibold text-on-surface">
            Storage by workspace
          </h2>
          <div className="flex flex-col gap-3.5">
            {workspaceBreakdown.length === 0 ? (
              <p className="text-xs text-on-surface-variant">No workspaces yet.</p>
            ) : (
              workspaceBreakdown.map((ws) => {
                const pct =
                  totalStorageMb > 0
                    ? Math.round((ws.storageMb / totalStorageMb) * 100)
                    : 0;
                return (
                  <div key={ws.workspaceId} className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <Link
                        href={`/workspaces/${ws.workspaceId}`}
                        className="font-medium text-on-surface hover:text-primary truncate"
                      >
                        {ws.name}
                      </Link>
                      <span className="font-mono text-on-surface-variant tabular-nums shrink-0">
                        {ws.storageMb} MB ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-surface overflow-hidden">
                      <div
                        className="h-full bg-secondary rounded-full"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Recent Activity Log */}
      <section className="bg-surface-container border border-outline-variant rounded-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-outline-variant flex items-center justify-between">
          <h2 className="font-headline text-base font-semibold text-on-surface">
            Recent activity
          </h2>
        </div>
        <div className="divide-y divide-outline-variant">
          {activities.slice(0, 6).map((act) => (
            <Link
              key={act.id}
              href={act.href}
              className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-moss-tint transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <ActivityGlyph icon={act.icon} className="w-4 h-4 text-primary shrink-0" />
                <span className="text-sm text-on-surface truncate">
                  {act.description}
                </span>
              </div>
              <span className="font-mono text-xs text-on-surface-variant tabular-nums shrink-0">
                {act.timeLabel}
              </span>
            </Link>
          ))}
        </div>
      </section>
    </AppShell>
  );
}
