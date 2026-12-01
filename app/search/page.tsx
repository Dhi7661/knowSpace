'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { FileText, FolderOpen, MessageSquare, Search, StickyNote } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useKnowSpace } from '@/components/KnowSpaceProvider';

function GlobalSearchInner() {
  const searchParams = useSearchParams();
  const initialQ = searchParams.get('q') || '';
  const { documents, workspaces, notes, chats } = useKnowSpace();

  const [query, setQuery] = useState(initialQ);
  const [scope, setScope] = useState<'all' | 'documents' | 'notes' | 'chats'>('all');

  const q = query.trim().toLowerCase();

  const pageMatches = useMemo(() => {
    const matches: {
      docId: string;
      docTitle: string;
      pageNumber: number;
      sectionTitle: string;
      snippet: string;
    }[] = [];
    for (const doc of documents) {
      for (const p of doc.pages) {
        const text = `${p.sectionTitle} ${p.paragraphs.join(' ')} ${
          p.highlightedCitation?.text || ''
        }`;
        if (!q || doc.title.toLowerCase().includes(q) || text.toLowerCase().includes(q)) {
          matches.push({
            docId: doc.id,
            docTitle: doc.title,
            pageNumber: p.pageNumber,
            sectionTitle: p.sectionTitle,
            snippet: p.paragraphs[0]?.slice(0, 160) || '',
          });
        }
      }
    }
    return matches.slice(0, 15);
  }, [documents, q]);

  const noteMatches = useMemo(
    () =>
      notes.filter(
        (n) =>
          !q ||
          n.title.toLowerCase().includes(q) ||
          n.body.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q))
      ),
    [notes, q]
  );

  const chatMatches = useMemo(
    () =>
      chats.filter(
        (c) =>
          !q ||
          c.title.toLowerCase().includes(q) ||
          c.messages.some((m) => m.content.toLowerCase().includes(q))
      ),
    [chats, q]
  );

  const workspaceMatches = useMemo(
    () =>
      workspaces.filter(
        (w) =>
          !q ||
          w.name.toLowerCase().includes(q) ||
          w.description.toLowerCase().includes(q)
      ),
    [workspaces, q]
  );

  return (
    <AppShell breadcrumbs={[{ label: 'Search' }]}>
      <section className="pb-4 border-b border-outline-variant">
        <h1 className="font-headline text-xl font-semibold text-on-surface tracking-tight">
          Search Knowledge Library
        </h1>
        <p className="text-sm text-on-surface-variant">
          Search across indexed document pages, workspaces, saved notes, and AI conversations.
        </p>
      </section>

      <section className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex items-center flex-1">
          <Search className="w-4 h-4 text-on-surface-variant absolute left-3 pointer-events-none" />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search passages, metrics, notes, or topics..."
            className="w-full h-10 pl-9 pr-3 rounded bg-surface-container border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-secondary"
          />
        </div>
        <div className="flex items-center gap-1 p-1 rounded bg-surface-container border border-outline-variant">
          {(['all', 'documents', 'notes', 'chats'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setScope(s)}
              className={`px-3 py-1 rounded-sm text-xs font-medium capitalize ${
                scope === s
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </section>

      <div className="flex flex-col gap-6">
        {(scope === 'all' || scope === 'documents') && (
          <section className="bg-surface-container border border-outline-variant rounded-md overflow-hidden">
            <div className="px-5 py-3 border-b border-outline-variant flex items-center justify-between">
              <h2 className="font-headline text-sm font-semibold text-on-surface flex items-center gap-2">
                <FileText className="w-4 h-4 text-primary" />
                <span>Document pages</span>
              </h2>
              <span className="font-mono text-xs text-on-surface-variant tabular-nums">
                {pageMatches.length} matches
              </span>
            </div>
            {pageMatches.length === 0 ? (
              <div className="p-6 text-xs text-on-surface-variant">
                No matching document pages.
              </div>
            ) : (
              <div className="divide-y divide-outline-variant">
                {pageMatches.map((m, idx) => (
                  <Link
                    key={`${m.docId}-${m.pageNumber}-${idx}`}
                    href={`/documents/${m.docId}?page=${m.pageNumber}`}
                    className="px-5 py-3.5 block hover:bg-moss-tint transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-on-surface">
                        {m.docTitle} — {m.sectionTitle}
                      </span>
                      <span className="px-2 py-0.5 rounded-sm bg-accent-tint border border-aged-brass font-mono text-[11px] text-on-surface shrink-0">
                        Page {m.pageNumber}
                      </span>
                    </div>
                    <p className="text-xs text-on-surface-variant mt-1 line-clamp-2">
                      {m.snippet}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </section>
        )}

        {scope === 'all' && workspaceMatches.length > 0 && (
          <section className="bg-surface-container border border-outline-variant rounded-md overflow-hidden">
            <div className="px-5 py-3 border-b border-outline-variant flex items-center justify-between">
              <h2 className="font-headline text-sm font-semibold text-on-surface flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-secondary" />
                <span>Workspaces</span>
              </h2>
              <span className="font-mono text-xs text-on-surface-variant tabular-nums">
                {workspaceMatches.length}
              </span>
            </div>
            <div className="divide-y divide-outline-variant">
              {workspaceMatches.map((ws) => (
                <Link
                  key={ws.id}
                  href={`/workspaces/${ws.id}`}
                  className="px-5 py-3 flex items-center justify-between hover:bg-moss-tint"
                >
                  <div>
                    <p className="text-sm font-semibold text-on-surface">{ws.name}</p>
                    <p className="text-xs text-on-surface-variant">{ws.description}</p>
                  </div>
                  <span className="text-xs text-on-surface-variant shrink-0">
                    {ws.visibility}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {(scope === 'all' || scope === 'notes') && (
          <section className="bg-surface-container border border-outline-variant rounded-md overflow-hidden">
            <div className="px-5 py-3 border-b border-outline-variant flex items-center justify-between">
              <h2 className="font-headline text-sm font-semibold text-on-surface flex items-center gap-2">
                <StickyNote className="w-4 h-4 text-accent" />
                <span>Notes</span>
              </h2>
              <span className="font-mono text-xs text-on-surface-variant tabular-nums">
                {noteMatches.length}
              </span>
            </div>
            {noteMatches.length === 0 ? (
              <div className="p-6 text-xs text-on-surface-variant">No matching notes.</div>
            ) : (
              <div className="divide-y divide-outline-variant">
                {noteMatches.map((n) => (
                  <Link
                    key={n.id}
                    href={`/notes?noteId=${n.id}`}
                    className="px-5 py-3 block hover:bg-moss-tint"
                  >
                    <p className="text-sm font-semibold text-on-surface">{n.title}</p>
                    <p className="text-xs text-on-surface-variant mt-0.5 line-clamp-1">
                      {n.body}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </section>
        )}

        {(scope === 'all' || scope === 'chats') && (
          <section className="bg-surface-container border border-outline-variant rounded-md overflow-hidden">
            <div className="px-5 py-3 border-b border-outline-variant flex items-center justify-between">
              <h2 className="font-headline text-sm font-semibold text-on-surface flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-primary" />
                <span>Conversations</span>
              </h2>
              <span className="font-mono text-xs text-on-surface-variant tabular-nums">
                {chatMatches.length}
              </span>
            </div>
            {chatMatches.length === 0 ? (
              <div className="p-6 text-xs text-on-surface-variant">
                No matching conversations.
              </div>
            ) : (
              <div className="divide-y divide-outline-variant">
                {chatMatches.map((c) => (
                  <Link
                    key={c.id}
                    href={`/documents/${c.documentId}?chatId=${c.id}`}
                    className="px-5 py-3 flex items-center justify-between hover:bg-moss-tint"
                  >
                    <span className="text-sm font-semibold text-on-surface truncate">
                      {c.title}
                    </span>
                    <span className="font-mono text-xs text-on-surface-variant shrink-0">
                      {c.timeLabel}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-on-surface-variant">Loading search...</div>}>
      <GlobalSearchInner />
    </Suspense>
  );
}
