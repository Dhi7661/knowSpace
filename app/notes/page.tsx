'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Bold,
  Bookmark,
  Heading2,
  Italic,
  List,
  Plus,
  Quote,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useKnowSpace } from '@/components/KnowSpaceProvider';
import { NoteItem } from '@/lib/types';

function NotesAndBookmarksInner() {
  const searchParams = useSearchParams();
  const initialNoteId = searchParams.get('noteId');

  const {
    notes,
    bookmarks,
    workspaces,
    documents,
    createNote,
    saveNote,
    deleteNote,
    removeBookmark,
  } = useKnowSpace();

  const [query, setQuery] = useState('');
  const [workspaceFilter, setWorkspaceFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'recent' | 'title'>('recent');
  const [selectedNoteOverride, setSelectedNoteOverride] = useState<string | null | undefined>(
    undefined
  );
  const [citationPickerOpen, setCitationPickerOpen] = useState(false);

  // Editable draft override for selected note
  const [draftOverride, setDraftOverride] = useState<NoteItem | null>(null);

  const selectedNoteId =
    selectedNoteOverride !== undefined
      ? selectedNoteOverride
      : initialNoteId && notes.some((n) => n.id === initialNoteId)
        ? initialNoteId
        : notes[0]?.id ?? null;

  const setSelectedNoteId = (id: string | null) => {
    setSelectedNoteOverride(id);
    setDraftOverride(null);
  };

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = notes.filter((n) => {
      if (workspaceFilter !== 'ALL' && n.workspaceId !== workspaceFilter) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.body.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
    return [...list].sort((a, b) =>
      sortBy === 'title' ? a.title.localeCompare(b.title) : b.sortTimestamp - a.sortTimestamp
    );
  }, [notes, query, workspaceFilter, sortBy]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === selectedNoteId) || null,
    [notes, selectedNoteId]
  );

  const draft =
    draftOverride && activeNote && draftOverride.id === activeNote.id
      ? draftOverride
      : activeNote;
  const setDraft = (next: NoteItem) => setDraftOverride(next);

  const handleCreateNewNote = () => {
    const created = createNote({
      title: 'New Research Note',
      workspaceId: workspaceFilter !== 'ALL' ? workspaceFilter : workspaces[0]?.id,
      heading: 'Summary observations',
      body: 'Capture key synthesis points and linked page citations here.',
      bullets: ['Key takeaway 1'],
    });
    setSelectedNoteId(created.id);
  };

  const handleInsertFormatting = (snippet: string) => {
    if (!draft) return;
    setDraft({
      ...draft,
      body: draft.body ? `${draft.body}\n${snippet}` : snippet,
    });
  };

  const handleInsertCitation = (citLabel: string) => {
    if (!draft) return;
    setDraft({
      ...draft,
      inlineCitation: citLabel,
      body: draft.body ? `${draft.body} ${citLabel}` : citLabel,
    });
    setCitationPickerOpen(false);
  };

  return (
    <AppShell breadcrumbs={[{ label: 'Notes & Bookmarks' }]}>
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-outline-variant">
        <div>
          <h1 className="font-headline text-xl font-semibold text-on-surface tracking-tight">
            Notes & Bookmarks
          </h1>
          <p className="text-sm text-on-surface-variant">
            Synthesize research notes alongside bookmarked document citations.
          </p>
        </div>
        <button
          type="button"
          onClick={handleCreateNewNote}
          className="inline-flex items-center gap-2 h-9 px-4 rounded bg-primary text-on-primary text-[13px] font-medium hover:bg-primary-hover whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Create note</span>
        </button>
      </section>

      {/* Filter Bar */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex items-center flex-1 max-w-md">
          <Search className="w-4 h-4 text-on-surface-variant absolute left-3 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notes or #tags..."
            className="w-full h-9 pl-9 pr-3 rounded bg-surface-container border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-secondary"
          />
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Filter by workspace"
            value={workspaceFilter}
            onChange={(e) => setWorkspaceFilter(e.target.value)}
            className="h-9 px-3 rounded bg-surface-container border border-outline-variant text-xs text-on-surface"
          >
            <option value="ALL">All workspaces</option>
            {workspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Sort notes"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'recent' | 'title')}
            className="h-9 px-3 rounded bg-surface-container border border-outline-variant text-xs text-on-surface"
          >
            <option value="recent">Recently updated</option>
            <option value="title">Title (A–Z)</option>
          </select>
        </div>
      </section>

      {/* 12-Col Notes & Editor Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 4 cols: Saved Notes + Bookmarked Citations */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          {/* Saved Notes List */}
          <section className="bg-surface-container border border-outline-variant rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-outline-variant flex items-center justify-between">
              <h2 className="font-headline text-sm font-semibold text-on-surface">
                Saved notes
              </h2>
              <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                {filteredNotes.length}
              </span>
            </div>

            {filteredNotes.length === 0 ? (
              <div className="p-5 text-center text-xs text-on-surface-variant">
                No notes match your search.
              </div>
            ) : (
              <div className="p-2 flex flex-col gap-1.5">
                {filteredNotes.map((note) => {
                  const selected = note.id === selectedNoteId;
                  const wsName =
                    workspaces.find((w) => w.id === note.workspaceId)?.name || 'Workspace';
                  return (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => setSelectedNoteId(note.id)}
                      className={`w-full text-left p-3 rounded border transition-colors ${
                        selected
                          ? 'bg-moss-tint border-secondary'
                          : 'bg-surface border-outline-variant hover:bg-moss-tint/60'
                      }`}
                    >
                      <p className="font-title text-sm font-semibold text-on-surface truncate">
                        {note.title}
                      </p>
                      <p className="text-xs text-on-surface-variant truncate mt-0.5">
                        {wsName} · {note.updatedLabel}
                      </p>
                      <div className="flex flex-wrap gap-1 mt-2">
                        {note.tags.map((tag) => (
                          <span
                            key={tag}
                            className="px-1.5 py-0.5 rounded-sm bg-surface-container border border-outline-variant font-mono text-[10px] text-on-surface-variant"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Bookmarked Citations List */}
          <section className="bg-surface-container border border-outline-variant rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-outline-variant flex items-center justify-between">
              <h2 className="font-headline text-sm font-semibold text-on-surface flex items-center gap-1.5">
                <Bookmark className="w-3.5 h-3.5 text-accent" />
                <span>Bookmarked citations</span>
              </h2>
              <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                {bookmarks.length}
              </span>
            </div>

            {bookmarks.length === 0 ? (
              <div className="p-5 text-center text-xs text-on-surface-variant">
                Bookmark passages inside the Document Reader to collect citations here.
              </div>
            ) : (
              <div className="divide-y divide-outline-variant">
                {bookmarks.map((bm) => (
                  <div key={bm.id} className="p-4 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`/documents/${bm.documentId}?page=${bm.pageNumber}`}
                        className="text-xs font-semibold text-primary hover:underline truncate"
                      >
                        {bm.documentTitle} · p. {bm.pageNumber}
                      </Link>
                      <button
                        type="button"
                        onClick={() => removeBookmark(bm.id)}
                        aria-label="Remove bookmark"
                        className="text-on-surface-variant hover:text-error shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-xs text-on-surface-variant text-pretty">
                      “{bm.excerpt}”
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right 8 cols: Live Note Editor */}
        <section className="lg:col-span-8 bg-surface-container border border-outline-variant rounded-md overflow-hidden">
          {!draft ? (
            <div className="p-12 text-center flex flex-col items-center gap-3">
              <p className="font-headline text-base font-semibold text-on-surface">
                No note selected
              </p>
              <p className="text-sm text-on-surface-variant max-w-sm">
                Select an existing note from the list or create a new note to begin writing.
              </p>
              <button
                type="button"
                onClick={handleCreateNewNote}
                className="h-9 px-4 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-hover"
              >
                Create new note
              </button>
            </div>
          ) : (
            <div className="flex flex-col">
              {/* Editor Toolbar */}
              <div className="px-5 py-3 bg-surface-container-high border-b border-outline-variant flex flex-wrap items-center justify-between gap-2 relative">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleInsertFormatting('## Subheading')}
                    title="Insert heading"
                    className="p-1.5 rounded text-on-surface-variant hover:bg-moss-tint hover:text-on-surface"
                  >
                    <Heading2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInsertFormatting('**bold text**')}
                    title="Insert bold"
                    className="p-1.5 rounded text-on-surface-variant hover:bg-moss-tint hover:text-on-surface"
                  >
                    <Bold className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInsertFormatting('*italic text*')}
                    title="Insert italic"
                    className="p-1.5 rounded text-on-surface-variant hover:bg-moss-tint hover:text-on-surface"
                  >
                    <Italic className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        bullets: [...draft.bullets, 'New bullet point'],
                      })
                    }
                    title="Add bullet point"
                    className="p-1.5 rounded text-on-surface-variant hover:bg-moss-tint hover:text-on-surface"
                  >
                    <List className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCitationPickerOpen((p) => !p)}
                    className="ml-1 h-7 px-2.5 rounded border border-aged-brass bg-accent-tint text-xs font-medium text-on-surface hover:bg-moss-tint inline-flex items-center gap-1"
                  >
                    <Quote className="w-3.5 h-3.5" />
                    <span>Insert citation</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      deleteNote(draft.id);
                      setSelectedNoteId(null);
                    }}
                    className="h-8 px-2.5 rounded border border-outline-variant bg-surface text-xs text-error hover:bg-error-container inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => saveNote(draft)}
                    className="h-8 px-3.5 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-hover inline-flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save note</span>
                  </button>
                </div>

                {citationPickerOpen && (
                  <div className="absolute left-5 top-12 w-72 bg-surface-container border border-outline-variant rounded-md z-20 p-2 flex flex-col gap-1">
                    <span className="px-2 py-1 text-[11px] font-medium uppercase text-on-surface-variant">
                      Insert citation reference
                    </span>
                    {bookmarks.map((bm) => (
                      <button
                        key={bm.id}
                        type="button"
                        onClick={() =>
                          handleInsertCitation(`[${bm.documentTitle} · p. ${bm.pageNumber}]`)
                        }
                        className="px-2.5 py-1.5 rounded text-left text-xs text-on-surface hover:bg-moss-tint truncate"
                      >
                        {bm.documentTitle} · p. {bm.pageNumber}
                      </button>
                    ))}
                    {documents.slice(0, 3).map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => handleInsertCitation(`[${d.title} · p. 1]`)}
                        className="px-2.5 py-1.5 rounded text-left text-xs text-on-surface-variant hover:bg-moss-tint truncate"
                      >
                        {d.title} · p. 1
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Editor Form Body */}
              <div className="p-6 flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <input
                    type="text"
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    aria-label="Note title"
                    className="font-headline text-lg font-semibold text-on-surface bg-transparent border-b border-transparent focus:border-outline-variant focus:outline-none pb-1"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Note workspace"
                      value={draft.workspaceId}
                      onChange={(e) =>
                        setDraft({ ...draft, workspaceId: e.target.value })
                      }
                      className="h-7 px-2 rounded bg-surface border border-outline-variant text-xs text-on-surface"
                    >
                      {workspaces.map((ws) => (
                        <option key={ws.id} value={ws.id}>
                          {ws.name}
                        </option>
                      ))}
                    </select>
                    <span className="font-mono text-[11px] text-on-surface-variant">
                      {draft.updatedLabel}
                    </span>
                    {draft.inlineCitation && (
                      <span className="px-2 py-0.5 rounded-sm bg-accent-tint border border-aged-brass font-mono text-[11px] text-on-surface">
                        {draft.inlineCitation}
                      </span>
                    )}
                  </div>
                </div>

                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium uppercase text-on-surface-variant">
                    Section heading
                  </span>
                  <input
                    type="text"
                    value={draft.heading}
                    onChange={(e) => setDraft({ ...draft, heading: e.target.value })}
                    className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm font-medium text-on-surface focus:outline-none focus:border-secondary"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium uppercase text-on-surface-variant">
                    Synthesis body
                  </span>
                  <textarea
                    rows={5}
                    value={draft.body}
                    onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                    className="p-3 rounded bg-surface border border-outline-variant text-sm leading-relaxed text-on-surface focus:outline-none focus:border-secondary resize-y"
                  />
                </label>

                <div className="flex flex-col gap-2">
                  <span className="text-[11px] font-medium uppercase text-on-surface-variant">
                    Key bullet points
                  </span>
                  {draft.bullets.map((bullet, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={bullet}
                        onChange={(e) => {
                          const next = [...draft.bullets];
                          next[idx] = e.target.value;
                          setDraft({ ...draft, bullets: next });
                        }}
                        className="flex-1 h-8 px-3 rounded bg-surface border border-outline-variant text-xs text-on-surface focus:outline-none focus:border-secondary"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            bullets: draft.bullets.filter((_, i) => i !== idx),
                          })
                        }
                        aria-label="Remove bullet"
                        className="p-1.5 text-on-surface-variant hover:text-error"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium uppercase text-on-surface-variant">
                    Follow-up note
                  </span>
                  <input
                    type="text"
                    value={draft.footerNote}
                    onChange={(e) => setDraft({ ...draft, footerNote: e.target.value })}
                    placeholder="Next actions or cross-references..."
                    className="h-9 px-3 rounded bg-surface border border-outline-variant text-xs text-on-surface focus:outline-none focus:border-secondary"
                  />
                </label>
              </div>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}

export default function NotesPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-on-surface-variant">Loading notes...</div>}>
      <NotesAndBookmarksInner />
    </Suspense>
  );
}
