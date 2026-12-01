'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { FolderPlus, Pin, PinOff, Search, Users } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useKnowSpace } from '@/components/KnowSpaceProvider';
import { WorkspaceGlyph } from '@/components/WorkspaceIcon';

export default function WorkspacesOverviewPage() {
  const {
    workspaces,
    workspacesLoading,
    workspacesError,
    refreshWorkspaces,
    documents,
    openCreateWorkspaceModal,
    togglePinWorkspace,
  } = useKnowSpace();

  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'All' | 'Shared' | 'Private'>('All');
  const [sortBy, setSortBy] = useState<'recent' | 'name' | 'docs'>('recent');

  const docCountMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const d of documents) {
      map[d.workspaceId] = (map[d.workspaceId] || 0) + 1;
    }
    return map;
  }, [documents]);

  const counts = useMemo(() => {
    return {
      All: workspaces.length,
      Shared: workspaces.filter((w) => w.visibility === 'Shared').length,
      Private: workspaces.filter((w) => w.visibility === 'Private').length,
    };
  }, [workspaces]);

  const filteredWorkspaces = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = workspaces.filter((w) => {
      if (tab !== 'All' && w.visibility !== tab) return false;
      if (!q) return true;
      return (
        w.name.toLowerCase().includes(q) || w.description.toLowerCase().includes(q)
      );
    });

      return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'docs') {
        const docsB = b.documentCount ?? docCountMap[b.id] ?? 0;
        const docsA = a.documentCount ?? docCountMap[a.id] ?? 0;
        return docsB - docsA;
      }
      return b.sortTimestamp - a.sortTimestamp;
    });
  }, [workspaces, query, tab, sortBy, docCountMap]);

  const pinnedWorkspaces = useMemo(
    () => workspaces.filter((w) => w.pinned),
    [workspaces]
  );

  return (
    <AppShell breadcrumbs={[{ label: 'Workspaces' }]}>
      {/* Header */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-outline-variant">
        <div>
          <h1 className="font-headline text-xl font-semibold text-on-surface tracking-tight">
            Workspaces
          </h1>
          <p className="text-sm text-on-surface-variant">
            Organize research collections, shared reports, and private study notes.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateWorkspaceModal}
          className="inline-flex items-center justify-center gap-2 h-9 px-4 rounded bg-primary text-on-primary text-[13px] font-medium hover:bg-primary-hover transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <FolderPlus className="w-4 h-4" />
          <span>Create workspace</span>
        </button>
      </section>

      {/* Filter & Search Bar */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded bg-surface-container border border-outline-variant self-start">
          {(['All', 'Shared', 'Private'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-3 py-1 rounded-sm text-xs font-medium whitespace-nowrap transition-colors ${
                tab === t
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface hover:bg-moss-tint'
              }`}
            >
              {t}{' '}
              <span className="font-mono text-[11px] opacity-80 tabular-nums">
                ({counts[t]})
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-on-surface-variant absolute left-3 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter workspaces..."
              className="h-9 pl-9 pr-3 rounded bg-surface-container border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-secondary w-full sm:w-64"
            />
          </div>

          <select
            aria-label="Sort workspaces"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'recent' | 'name' | 'docs')}
            className="h-9 px-3 rounded bg-surface-container border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
          >
            <option value="recent">Sort: Recently updated</option>
            <option value="name">Sort: Name (A–Z)</option>
            <option value="docs">Sort: Document count</option>
          </select>
        </div>
      </section>

      {/* Pinned Workspaces */}
      {pinnedWorkspaces.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-headline text-sm font-semibold text-on-surface uppercase tracking-wide">
            Pinned workspaces
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pinnedWorkspaces.map((ws) => (
              <div
                key={ws.id}
                className="bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col justify-between gap-4 hover:border-secondary transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <Link
                    href={`/workspaces/${ws.id}`}
                    className="flex items-start gap-3 min-w-0 flex-1"
                  >
                    <div className="w-10 h-10 rounded bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
                      <WorkspaceGlyph icon={ws.icon} className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-title text-base font-semibold text-on-surface hover:text-primary truncate">
                        {ws.name}
                      </h3>
                      <p className="text-[13px] text-on-surface-variant text-pretty mt-0.5">
                        {ws.description}
                      </p>
                    </div>
                  </Link>

                  <button
                    type="button"
                    onClick={() => togglePinWorkspace(ws.id)}
                    aria-label={`Unpin ${ws.name}`}
                    className="p-1.5 rounded text-accent hover:bg-accent-tint shrink-0"
                    title="Unpin workspace"
                  >
                    <PinOff className="w-4 h-4" />
                  </button>
                </div>

                <div className="pt-3 border-t border-outline-variant flex items-center justify-between gap-3 text-xs text-on-surface-variant">
                  <div className="flex items-center gap-3">
                    <span className="font-mono tabular-nums text-on-surface">
                      {ws.documentCount ?? docCountMap[ws.id] ?? 0} documents
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      {ws.visibility} ({ws.memberCount})
                    </span>
                  </div>
                  <span className="font-mono text-[11px]">Updated {ws.updatedLabel}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* All Workspaces Table */}
      <section className="bg-surface-container border border-outline-variant rounded-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-outline-variant flex items-center justify-between">
          <h2 className="font-headline text-base font-semibold text-on-surface">
            All workspaces
          </h2>
          <span className="font-mono text-xs text-on-surface-variant tabular-nums">
            {filteredWorkspaces.length} total
          </span>
        </div>

        <div className="hidden md:grid grid-cols-12 gap-3 px-5 py-2.5 bg-surface-container-high border-b border-outline-variant">
          <span className="col-span-5 text-[11px] font-medium text-on-surface-variant uppercase">
            Workspace
          </span>
          <span className="col-span-2 text-[11px] font-medium text-on-surface-variant uppercase">
            Visibility
          </span>
          <span className="col-span-2 text-[11px] font-medium text-on-surface-variant uppercase">
            Documents
          </span>
          <span className="col-span-2 text-[11px] font-medium text-on-surface-variant uppercase">
            Updated
          </span>
          <span className="col-span-1 text-[11px] font-medium text-on-surface-variant uppercase text-right">
            Pin
          </span>
        </div>

        {workspacesLoading && workspaces.length === 0 ? (
          <div className="p-8 text-center text-sm text-on-surface-variant">
            Loading workspaces...
          </div>
        ) : workspacesError ? (
          <div className="p-6 flex items-center justify-between gap-3 bg-error-container">
            <span className="text-xs text-on-error-container">{workspacesError}</span>
            <button
              type="button"
              onClick={() => void refreshWorkspaces()}
              className="h-8 px-3 rounded bg-surface border border-outline-variant text-xs font-medium text-on-surface hover:bg-moss-tint"
            >
              Retry
            </button>
          </div>
        ) : filteredWorkspaces.length === 0 ? (
          <div className="p-8 text-center text-sm text-on-surface-variant">
            {workspaces.length === 0
              ? 'No workspaces yet. Create one to get started.'
              : 'No workspaces match your current filters.'}
          </div>
        ) : (
          <div className="divide-y divide-outline-variant">
            {filteredWorkspaces.map((ws) => (
              <div
                key={ws.id}
                className="px-5 py-3.5 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-3 items-center hover:bg-moss-tint transition-colors"
              >
                <div className="md:col-span-5 flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded bg-moss-tint border border-outline-variant text-primary flex items-center justify-center shrink-0">
                    <WorkspaceGlyph icon={ws.icon} className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <Link
                      href={`/workspaces/${ws.id}`}
                      className="font-title text-sm font-semibold text-on-surface hover:text-primary block truncate"
                    >
                      {ws.name}
                    </Link>
                    <p className="text-xs text-on-surface-variant truncate">
                      {ws.description}
                    </p>
                  </div>
                </div>

                <div className="md:col-span-2">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-sm bg-surface border border-outline-variant text-xs text-on-surface-variant">
                    {ws.visibility}
                  </span>
                </div>

                <div className="md:col-span-2">
                  <span className="font-mono text-xs text-on-surface tabular-nums">
                    {ws.documentCount ?? docCountMap[ws.id] ?? 0} docs
                  </span>
                </div>

                <div className="md:col-span-2">
                  <span className="font-mono text-xs text-on-surface-variant tabular-nums">
                    {ws.updatedLabel}
                  </span>
                </div>

                <div className="md:col-span-1 flex md:justify-end">
                  <button
                    type="button"
                    onClick={() => togglePinWorkspace(ws.id)}
                    aria-label={ws.pinned ? `Unpin ${ws.name}` : `Pin ${ws.name}`}
                    className={`p-1.5 rounded transition-colors ${
                      ws.pinned
                        ? 'text-accent bg-accent-tint'
                        : 'text-on-surface-variant hover:bg-surface'
                    }`}
                  >
                    <Pin className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
