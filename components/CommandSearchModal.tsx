'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { FileText, FolderOpen, MessageSquare, Search, StickyNote, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useKnowSpace } from './KnowSpaceProvider';

export function CommandSearchModal() {
  const {
    isCommandSearchOpen,
    closeCommandSearch,
    documents,
    workspaces,
    notes,
    chats,
  } = useKnowSpace();

  const [query, setQuery] = useState('');

  const handleClose = () => {
    setQuery('');
    closeCommandSearch();
  };

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matchedDocs = documents
      .filter(
        (d) =>
          !q ||
          d.title.toLowerCase().includes(q) ||
          d.pages.some((p) =>
            p.paragraphs.some((para) => para.toLowerCase().includes(q))
          )
      )
      .slice(0, 5);
    const matchedWorkspaces = workspaces
      .filter((w) => !q || w.name.toLowerCase().includes(q) || w.description.toLowerCase().includes(q))
      .slice(0, 3);
    const matchedNotes = notes
      .filter(
        (n) =>
          !q ||
          n.title.toLowerCase().includes(q) ||
          n.body.toLowerCase().includes(q)
      )
      .slice(0, 3);
    const matchedChats = chats
      .filter((c) => !q || c.title.toLowerCase().includes(q))
      .slice(0, 3);

    return { matchedDocs, matchedWorkspaces, matchedNotes, matchedChats };
  }, [query, documents, workspaces, notes, chats]);

  return (
    <AnimatePresence>
      {isCommandSearchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-16 px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Global search"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleClose}
            className="fixed inset-0 bg-midnight-botanical/50"
          />
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.16 }}
            className="relative z-10 w-full max-w-xl bg-surface-container border border-outline-variant rounded-md overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-outline-variant flex items-center gap-3">
              <Search className="w-4 h-4 text-on-surface-variant shrink-0" />
              <input
                type="search"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search documents, workspaces, notes, or chat threads..."
                className="flex-1 bg-transparent text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none"
              />
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close search"
                className="p-1 rounded text-on-surface-variant hover:bg-moss-tint"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-96 overflow-y-auto divide-y divide-outline-variant">
              {results.matchedDocs.length > 0 && (
                <div className="p-2">
                  <p className="px-2.5 py-1 text-[11px] font-medium uppercase text-on-surface-variant">
                    Documents
                  </p>
                  {results.matchedDocs.map((doc) => (
                    <Link
                      key={doc.id}
                      href={`/documents/${doc.id}`}
                      onClick={handleClose}
                      className="flex items-center justify-between gap-3 px-2.5 py-2 rounded hover:bg-moss-tint"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="w-4 h-4 text-primary shrink-0" />
                        <span className="text-sm font-medium text-on-surface truncate">
                          {doc.title}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-on-surface-variant shrink-0 tabular-nums">
                        {doc.pageCount}p · {doc.fileType}
                      </span>
                    </Link>
                  ))}
                </div>
              )}

              {results.matchedWorkspaces.length > 0 && (
                <div className="p-2">
                  <p className="px-2.5 py-1 text-[11px] font-medium uppercase text-on-surface-variant">
                    Workspaces
                  </p>
                  {results.matchedWorkspaces.map((ws) => (
                    <Link
                      key={ws.id}
                      href={`/workspaces/${ws.id}`}
                      onClick={handleClose}
                      className="flex items-center justify-between gap-3 px-2.5 py-2 rounded hover:bg-moss-tint"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FolderOpen className="w-4 h-4 text-secondary shrink-0" />
                        <span className="text-sm font-medium text-on-surface truncate">
                          {ws.name}
                        </span>
                      </div>
                      <span className="text-xs text-on-surface-variant shrink-0">
                        {ws.visibility}
                      </span>
                    </Link>
                  ))}
                </div>
              )}

              {results.matchedNotes.length > 0 && (
                <div className="p-2">
                  <p className="px-2.5 py-1 text-[11px] font-medium uppercase text-on-surface-variant">
                    Notes
                  </p>
                  {results.matchedNotes.map((note) => (
                    <Link
                      key={note.id}
                      href={`/notes?noteId=${note.id}`}
                      onClick={handleClose}
                      className="flex items-center justify-between gap-3 px-2.5 py-2 rounded hover:bg-moss-tint"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <StickyNote className="w-4 h-4 text-accent shrink-0" />
                        <span className="text-sm font-medium text-on-surface truncate">
                          {note.title}
                        </span>
                      </div>
                      <span className="text-xs text-on-surface-variant shrink-0">
                        {note.updatedLabel}
                      </span>
                    </Link>
                  ))}
                </div>
              )}

              {results.matchedChats.length > 0 && (
                <div className="p-2">
                  <p className="px-2.5 py-1 text-[11px] font-medium uppercase text-on-surface-variant">
                    Conversations
                  </p>
                  {results.matchedChats.map((chat) => (
                    <Link
                      key={chat.id}
                      href={`/documents/${chat.documentId}?chatId=${chat.id}`}
                      onClick={handleClose}
                      className="flex items-center justify-between gap-3 px-2.5 py-2 rounded hover:bg-moss-tint"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <MessageSquare className="w-4 h-4 text-primary shrink-0" />
                        <span className="text-sm font-medium text-on-surface truncate">
                          {chat.title}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-on-surface-variant shrink-0">
                        {chat.timeLabel}
                      </span>
                    </Link>
                  ))}
                </div>
              )}

              {results.matchedDocs.length === 0 &&
                results.matchedWorkspaces.length === 0 &&
                results.matchedNotes.length === 0 &&
                results.matchedChats.length === 0 && (
                  <div className="p-8 text-center text-sm text-on-surface-variant">
                    No matching documents, workspaces, notes, or conversations found.
                  </div>
                )}
            </div>

            <div className="px-4 py-2.5 bg-surface-container-high border-t border-outline-variant flex items-center justify-between">
              <Link
                href={`/search${query ? `?q=${encodeURIComponent(query)}` : ''}`}
                onClick={handleClose}
                className="text-xs font-medium text-primary hover:underline"
              >
                Open full search view
              </Link>
              <span className="font-mono text-[11px] text-on-surface-variant">ESC to close</span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
