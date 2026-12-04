'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useKnowSpace } from '@/components/KnowSpaceProvider';

const DATE_GROUPS: Array<'Today' | 'Yesterday' | 'Earlier this week'> = [
  'Today',
  'Yesterday',
  'Earlier this week',
];

export default function ChatHistoryPage() {
  const router = useRouter();
  const {
    chats,
    chatsLoading,
    chatsError,
    workspaces,
    documents,
    createChatThread,
    renameChatThread,
    deleteChatThread,
    showToast,
  } = useKnowSpace();

  const [query, setQuery] = useState('');
  const [workspaceFilter, setWorkspaceFilter] = useState('ALL');
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const filteredChats = useMemo(() => {
    const q = query.trim().toLowerCase();
    return chats.filter((c) => {
      if (workspaceFilter !== 'ALL' && c.workspaceId !== workspaceFilter) return false;
      if (!q) return true;
      const docTitle =
        documents.find((d) => d.id === c.documentId)?.title.toLowerCase() || '';
      return (
        c.title.toLowerCase().includes(q) || docTitle.includes(q)
      );
    });
  }, [chats, query, workspaceFilter, documents]);

  const handleNewChat = async () => {
    const firstDoc =
      documents.find((d) => d.status === 'READY' || d.status === 'Indexed') || documents[0];
    const targetWorkspaceId = firstDoc?.workspaceId || workspaces[0]?.id;
    if (!targetWorkspaceId) {
      showToast('Create a workspace first to start a chat.', 'info');
      return;
    }
    try {
      const thread = await createChatThread(firstDoc?.id || targetWorkspaceId);
      const targetDocId = thread.documentId || firstDoc?.id;
      if (targetDocId) {
        router.push(`/documents/${targetDocId}?chatId=${thread.id}`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to create chat.', 'error');
    }
  };

  return (
    <AppShell breadcrumbs={[{ label: 'Chat History' }]}>
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-outline-variant">
        <div>
          <h1 className="font-headline text-xl font-semibold text-on-surface tracking-tight">
            Chat History
          </h1>
          <p className="text-sm text-on-surface-variant">
            Revisit citation-backed AI conversations organized by recency and workspace.
          </p>
        </div>
        <button
          type="button"
          onClick={handleNewChat}
          className="inline-flex items-center gap-2 h-9 px-4 rounded bg-primary text-on-primary text-[13px] font-medium hover:bg-primary-hover whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>New chat</span>
        </button>
      </section>

      {/* Search & Filter */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex items-center flex-1 max-w-md">
          <Search className="w-4 h-4 text-on-surface-variant absolute left-3 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversations or documents..."
            className="w-full h-9 pl-9 pr-3 rounded bg-surface-container border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-secondary"
          />
        </div>
        <select
          aria-label="Filter by workspace"
          value={workspaceFilter}
          onChange={(e) => setWorkspaceFilter(e.target.value)}
          className="h-9 px-3 rounded bg-surface-container border border-outline-variant text-xs text-on-surface self-start sm:self-auto"
        >
          <option value="ALL">All workspaces</option>
          {workspaces.map((ws) => (
            <option key={ws.id} value={ws.id}>
              {ws.name}
            </option>
          ))}
        </select>
      </section>

      {chatsError && (
        <div className="p-3 rounded bg-error-container text-xs text-on-error-container">
          {chatsError}
        </div>
      )}

      {chatsLoading && chats.length === 0 ? (
        <section className="bg-surface-container border border-outline-variant rounded-md p-10 text-center text-sm text-on-surface-variant">
          Loading conversations...
        </section>
      ) : filteredChats.length === 0 ? (
        <section className="bg-surface-container border border-outline-variant rounded-md p-10 text-center flex flex-col items-center gap-3">
          <MessageSquare className="w-6 h-6 text-on-surface-variant" />
          <h2 className="font-headline text-base font-semibold text-on-surface">
            No conversations found
          </h2>
          <p className="text-sm text-on-surface-variant max-w-sm">
            Start a new document chat or clear your active workspace and search filters.
          </p>
          <button
            type="button"
            onClick={handleNewChat}
            className="h-9 px-4 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-hover"
          >
            Start new chat
          </button>
        </section>
      ) : (
        <div className="flex flex-col gap-6">
          {DATE_GROUPS.map((group) => {
            const items = filteredChats.filter((c) => c.dateGroup === group);
            if (items.length === 0) return null;
            return (
              <section key={group} className="flex flex-col gap-2.5">
                <h2 className="font-headline text-xs font-semibold text-on-surface-variant uppercase tracking-wide">
                  {group}
                </h2>
                <div className="bg-surface-container border border-outline-variant rounded-md divide-y divide-outline-variant">
                  {items.map((chat) => {
                    const wsName =
                      workspaces.find((w) => w.id === chat.workspaceId)?.name || 'Workspace';
                    const docTitle =
                      documents.find((d) => d.id === chat.documentId)?.title || 'Document';
                    const isRenaming = renamingId === chat.id;

                    return (
                      <div
                        key={chat.id}
                        className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-moss-tint transition-colors relative"
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <MessageSquare className="w-4 h-4 text-primary shrink-0 mt-1" />
                          <div className="min-w-0 flex-1">
                            {isRenaming ? (
                              <form
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  try {
                                    await renameChatThread(chat.id, renameValue);
                                    setRenamingId(null);
                                  } catch (err) {
                                    showToast(
                                      err instanceof Error ? err.message : 'Unable to rename chat.',
                                      'error'
                                    );
                                  }
                                }}
                                className="flex items-center gap-2"
                              >
                                <input
                                  type="text"
                                  autoFocus
                                  value={renameValue}
                                  onChange={(e) => setRenameValue(e.target.value)}
                                  className="h-8 px-2.5 rounded bg-surface border border-secondary text-sm text-on-surface flex-1 max-w-md"
                                />
                                <button
                                  type="submit"
                                  className="h-8 px-3 rounded bg-primary text-on-primary text-xs font-medium"
                                >
                                  Save
                                </button>
                              </form>
                            ) : (
                              <Link
                                href={`/documents/${chat.documentId}?chatId=${chat.id}`}
                                className="font-title text-sm font-semibold text-on-surface hover:text-primary block truncate"
                              >
                                {chat.title}
                              </Link>
                            )}
                            <p className="text-xs text-on-surface-variant truncate mt-0.5">
                              {wsName} · {chat.messageCount ?? chat.messages.length} messages
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 relative">
                          <span className="font-mono text-xs text-on-surface-variant tabular-nums">
                            {chat.timeLabel}
                          </span>
                          <Link
                            href={chat.documentId ? `/documents/${chat.documentId}?chatId=${chat.id}` : '/documents'}
                            className="h-7 px-2.5 rounded border border-outline-variant bg-surface text-xs font-medium text-on-surface hover:bg-surface-container inline-flex items-center"
                          >
                            Open
                          </Link>
                          <button
                            type="button"
                            onClick={() =>
                              setMenuOpenId((curr) => (curr === chat.id ? null : chat.id))
                            }
                            aria-label={`Options for ${chat.title}`}
                            className="w-7 h-7 rounded flex items-center justify-center text-on-surface-variant hover:bg-surface"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>

                          {menuOpenId === chat.id && (
                            <div className="absolute right-0 top-9 w-40 bg-surface-container border border-outline-variant rounded-md z-20 p-1 flex flex-col">
                              <Link
                                href={`/documents/${chat.documentId}?chatId=${chat.id}`}
                                onClick={() => setMenuOpenId(null)}
                                className="px-2.5 py-1.5 rounded text-xs text-on-surface hover:bg-moss-tint"
                              >
                                Open conversation
                              </Link>
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingId(chat.id);
                                  setRenameValue(chat.title);
                                  setMenuOpenId(null);
                                }}
                                className="px-2.5 py-1.5 rounded text-xs text-on-surface hover:bg-moss-tint text-left flex items-center gap-1.5"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Rename</span>
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  setMenuOpenId(null);
                                  try {
                                    await deleteChatThread(chat.id);
                                  } catch (err) {
                                    showToast(
                                      err instanceof Error ? err.message : 'Unable to delete chat.',
                                      'error'
                                    );
                                  }
                                }}
                                className="px-2.5 py-1.5 rounded text-xs text-error hover:bg-error-container text-left flex items-center gap-1.5"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Delete</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
