'use client';

import React, { use, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Folder,
  FolderPlus,
  LayoutGrid,
  List,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import { useKnowSpace } from '@/components/KnowSpaceProvider';
import {
  DocumentFileGlyph,
  DocumentStatusBadge,
  WorkspaceGlyph,
} from '@/components/WorkspaceIcon';

export default function WorkspaceDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const { user } = useAuth();
  const {
    workspaces,
    workspacesLoading,
    documents,
    openUploadModal,
    createFolder,
    renameWorkspace,
    deleteWorkspace,
    deleteDocument,
    retryFailedDocument,
    showToast,
  } = useKnowSpace();

  const workspace = workspaces.find((w) => w.id === id);
  const isProtectedDemoSample =
    user?.email === 'demo@knowspace.app' && workspace?.name === 'KnowSpace Sample Library';

  const [query, setQuery] = useState('');
  const [selectedFolder, setSelectedFolder] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'recent' | 'title'>('recent');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');

  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [folderInput, setFolderInput] = useState('');

  const [renameOpen, setRenameOpen] = useState(false);
  const [renameName, setRenameName] = useState('');
  const [renameDesc, setRenameDesc] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const workspaceDocs = useMemo(
    () => documents.filter((d) => d.workspaceId === workspace?.id),
    [documents, workspace?.id]
  );

  const folderDocCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const d of workspaceDocs) {
      map[d.folderName] = (map[d.folderName] || 0) + 1;
    }
    return map;
  }, [workspaceDocs]);

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = workspaceDocs.filter((d) => {
      if (selectedFolder !== 'ALL' && d.folderName !== selectedFolder) return false;
      if (typeFilter !== 'ALL' && d.fileType !== typeFilter) return false;
      if (q && !d.title.toLowerCase().includes(q)) return false;
      return true;
    });
    return [...list].sort((a, b) =>
      sortBy === 'title' ? a.title.localeCompare(b.title) : b.sortTimestamp - a.sortTimestamp
    );
  }, [workspaceDocs, selectedFolder, typeFilter, query, sortBy]);

  if (workspacesLoading && !workspace) {
    return (
      <AppShell breadcrumbs={[{ label: 'Workspaces', href: '/workspaces' }, { label: 'Loading...' }]}>
        <div className="bg-surface-container border border-outline-variant rounded-md p-8 text-center text-sm text-on-surface-variant">
          Loading workspace...
        </div>
      </AppShell>
    );
  }

  if (!workspace) {
    return (
      <AppShell breadcrumbs={[{ label: 'Workspaces', href: '/workspaces' }, { label: 'Not found' }]}>
        <div className="bg-surface-container border border-outline-variant rounded-md p-8 text-center">
          <p className="text-sm text-on-surface-variant">Workspace not found.</p>
          <Link href="/workspaces" className="text-xs font-medium text-primary hover:underline mt-2 inline-block">
            Back to Workspaces
          </Link>
        </div>
      </AppShell>
    );
  }

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameName.trim() || actionBusy) return;
    setActionError(null);
    setActionBusy(true);
    try {
      await renameWorkspace(workspace.id, {
        name: renameName.trim(),
        description: renameDesc.trim() || null,
      });
      setRenameOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to rename workspace.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteWorkspace = async () => {
    if (actionBusy) return;
    setActionError(null);
    setActionBusy(true);
    try {
      await deleteWorkspace(workspace.id);
      router.replace('/workspaces');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete workspace.');
      setActionBusy(false);
    }
  };

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderInput.trim()) return;
    createFolder(workspace.id, folderInput);
    setFolderInput('');
    setNewFolderOpen(false);
  };

  const renderDocActionMenu = (doc: (typeof filteredDocs)[number]) => (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpenMenuId((curr) => (curr === doc.id ? null : doc.id))}
        aria-label={`More actions for ${doc.title}`}
        className="w-7 h-7 rounded flex items-center justify-center text-on-surface-variant hover:bg-moss-tint"
      >
        <MoreHorizontal className="w-4 h-4" />
      </button>
      {openMenuId === doc.id && (
        <div className="absolute right-0 top-8 w-44 bg-surface-container border border-outline-variant rounded-md z-20 p-1 flex flex-col">
          <Link
            href={`/documents/${doc.id}`}
            onClick={() => setOpenMenuId(null)}
            className="px-2.5 py-1.5 rounded text-xs text-on-surface hover:bg-moss-tint"
          >
            Open in Reader
          </Link>
          <Link
            href={`/ai-tools/summarizer?docId=${doc.id}`}
            onClick={() => setOpenMenuId(null)}
            className="px-2.5 py-1.5 rounded text-xs text-on-surface hover:bg-moss-tint"
          >
            Summarize document
          </Link>
          <Link
            href={`/ai-tools/quiz?docId=${doc.id}`}
            onClick={() => setOpenMenuId(null)}
            className="px-2.5 py-1.5 rounded text-xs text-on-surface hover:bg-moss-tint"
          >
            Generate quiz
          </Link>
          {(doc.status === 'FAILED' || doc.status === 'Failed') && (
            <button
              type="button"
              onClick={async () => {
                setOpenMenuId(null);
                await retryFailedDocument(doc.id);
              }}
              className="px-2.5 py-1.5 rounded text-xs text-on-surface hover:bg-moss-tint text-left flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reprocess</span>
            </button>
          )}
          {isProtectedDemoSample ? (
            <button
              type="button"
              disabled
              title="Prohibited in the shared demo account"
              className="px-2.5 py-1.5 rounded text-xs text-on-surface-variant opacity-60 cursor-not-allowed text-left flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete (prohibited in demo)</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={async () => {
                setOpenMenuId(null);
                try {
                  await deleteDocument(doc.id);
                } catch (err) {
                  showToast(
                    err instanceof Error ? err.message : 'Unable to delete document.',
                    'error'
                  );
                }
              }}
              className="px-2.5 py-1.5 rounded text-xs text-error hover:bg-error-container text-left flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete document</span>
            </button>
          )}
        </div>
      )}
    </div>
  );

  return (
    <AppShell
      breadcrumbs={[
        { label: 'Workspaces', href: '/workspaces' },
        { label: workspace.name },
      ]}
    >
      {/* Workspace Header */}
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-outline-variant">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
            <WorkspaceGlyph icon={workspace.icon} className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-headline text-xl font-semibold text-on-surface tracking-tight">
                {workspace.name}
              </h1>
              <span className="font-mono text-xs px-2 py-0.5 rounded-sm bg-moss-tint border border-outline-variant text-on-surface tabular-nums">
                {workspaceDocs.length} documents
              </span>
            </div>
            <p className="text-sm text-on-surface-variant mt-0.5">{workspace.description}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isProtectedDemoSample}
            title={
              isProtectedDemoSample
                ? 'Renaming is prohibited for the shared demo library'
                : undefined
            }
            onClick={() => {
              setRenameName(workspace.name);
              setRenameDesc(
                workspace.description === 'No description provided.'
                  ? ''
                  : workspace.description
              );
              setRenameOpen((p) => !p);
              setConfirmDeleteOpen(false);
            }}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded bg-surface-container border border-outline-variant text-[13px] font-medium text-on-surface hover:bg-moss-tint disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Pencil className="w-4 h-4" />
            <span>Rename</span>
          </button>
          <button
            type="button"
            disabled={isProtectedDemoSample}
            title={
              isProtectedDemoSample
                ? 'Deleting is prohibited for the shared demo library'
                : undefined
            }
            onClick={() => {
              setConfirmDeleteOpen((p) => !p);
              setRenameOpen(false);
            }}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded bg-surface-container border border-outline-variant text-[13px] font-medium text-error hover:bg-error-container disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Trash2 className="w-4 h-4" />
            <span>Delete</span>
          </button>
          <button
            type="button"
            onClick={() => setNewFolderOpen((p) => !p)}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded bg-surface-container border border-outline-variant text-[13px] font-medium text-on-surface hover:bg-moss-tint whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4" />
            <span>Create folder</span>
          </button>
          <button
            type="button"
            onClick={() => openUploadModal(workspace.id)}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded bg-primary text-on-primary text-[13px] font-medium hover:bg-primary-hover whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>Upload documents</span>
          </button>
        </div>
      </section>

      {isProtectedDemoSample && (
        <div className="px-4 py-2.5 rounded-md bg-moss-tint/60 border border-outline-variant text-xs text-on-surface-variant">
          <strong>Demo protection active:</strong> Renaming or deleting{' '}
          <span className="font-medium text-on-surface">KnowSpace Sample Library</span> and its
          preloaded documents is prohibited in the shared demo account. Create a new workspace or
          personal account to test editing and deletion.
        </div>
      )}

      {actionError && (
        <div className="p-3 rounded bg-error-container text-xs text-on-error-container">
          {actionError}
        </div>
      )}

      {renameOpen && (
        <form
          onSubmit={handleRenameSubmit}
          className="bg-surface-container border border-outline-variant rounded-md p-4 flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3"
        >
          <input
            type="text"
            required
            value={renameName}
            onChange={(e) => setRenameName(e.target.value)}
            placeholder="Workspace name"
            className="flex-1 min-w-48 h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
          />
          <input
            type="text"
            value={renameDesc}
            onChange={(e) => setRenameDesc(e.target.value)}
            placeholder="Description (optional)"
            className="flex-1 min-w-52 h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRenameOpen(false)}
              className="h-9 px-3 rounded border border-outline-variant bg-surface text-xs text-on-surface"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={actionBusy}
              className="h-9 px-4 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-hover disabled:opacity-50"
            >
              {actionBusy ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      )}

      {confirmDeleteOpen && (
        <div className="bg-surface-container border border-error/40 rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-on-surface">
            Delete workspace <strong>{workspace.name}</strong> and all its documents and chats?
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(false)}
              className="h-8 px-3 rounded border border-outline-variant bg-surface text-xs text-on-surface"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void handleDeleteWorkspace()}
              className="h-8 px-3 rounded bg-error text-on-error text-xs font-medium disabled:opacity-50"
            >
              {actionBusy ? 'Deleting...' : 'Confirm delete'}
            </button>
          </div>
        </div>
      )}

      {/* Inline Create Folder Bar */}
      {newFolderOpen && (
        <form
          onSubmit={handleCreateFolder}
          className="bg-surface-container border border-outline-variant rounded-md p-4 flex flex-wrap items-center gap-3"
        >
          <input
            type="text"
            autoFocus
            value={folderInput}
            onChange={(e) => setFolderInput(e.target.value)}
            placeholder="New folder name (e.g. Q1 Interviews)"
            className="flex-1 min-w-52 h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
          />
          <button
            type="submit"
            className="h-9 px-4 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-hover"
          >
            Add folder
          </button>
          <button
            type="button"
            onClick={() => setNewFolderOpen(false)}
            className="h-9 px-3 rounded border border-outline-variant bg-surface text-xs text-on-surface hover:bg-moss-tint"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Folders Grid */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-sm font-semibold text-on-surface uppercase tracking-wide">
            Folders
          </h2>
          {selectedFolder !== 'ALL' && (
            <button
              type="button"
              onClick={() => setSelectedFolder('ALL')}
              className="text-xs font-medium text-primary hover:underline"
            >
              Show all folders
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {workspace.folders.map((folder) => {
            const active = selectedFolder === folder.name;
            return (
              <button
                key={folder.id}
                type="button"
                onClick={() => setSelectedFolder(active ? 'ALL' : folder.name)}
                className={`p-3.5 rounded-md border text-left transition-colors flex items-center justify-between gap-2 ${
                  active
                    ? 'bg-moss-selected border-secondary text-on-surface'
                    : 'bg-surface-container border-outline-variant hover:bg-moss-tint'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Folder className="w-4 h-4 text-primary shrink-0" />
                  <span className="text-xs font-semibold text-on-surface truncate">
                    {folder.name}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-on-surface-variant tabular-nums shrink-0">
                  {folderDocCounts[folder.name] || 0}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Filter & View Switcher */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex items-center flex-1 max-w-sm">
          <Search className="w-4 h-4 text-on-surface-variant absolute left-3 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search documents in workspace..."
            className="w-full h-9 pl-9 pr-3 rounded bg-surface-container border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-secondary"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by file type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-9 px-3 rounded bg-surface-container border border-outline-variant text-xs text-on-surface"
          >
            <option value="ALL">All types</option>
            <option value="PDF">PDF</option>
            <option value="DOCX">DOCX</option>
            <option value="MD">Markdown</option>
            <option value="TXT">Text</option>
          </select>

          <select
            aria-label="Sort documents"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'recent' | 'title')}
            className="h-9 px-3 rounded bg-surface-container border border-outline-variant text-xs text-on-surface"
          >
            <option value="recent">Newest first</option>
            <option value="title">Title (A–Z)</option>
          </select>

          <div className="flex items-center border border-outline-variant rounded bg-surface-container p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className={`p-1.5 rounded-sm ${
                viewMode === 'list' ? 'bg-primary text-on-primary' : 'text-on-surface-variant'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={`p-1.5 rounded-sm ${
                viewMode === 'grid' ? 'bg-primary text-on-primary' : 'text-on-surface-variant'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Document Collection */}
      {filteredDocs.length === 0 ? (
        <div className="bg-surface-container border border-outline-variant rounded-md p-8 text-center flex flex-col items-center gap-2">
          <p className="text-sm font-medium text-on-surface">No documents in this view</p>
          <p className="text-xs text-on-surface-variant">
            Upload a document to this workspace or clear folder filters.
          </p>
        </div>
      ) : viewMode === 'list' ? (
        <section className="bg-surface-container border border-outline-variant rounded-md overflow-visible">
          <div className="hidden md:grid grid-cols-12 gap-3 px-5 py-2.5 bg-surface-container-high border-b border-outline-variant rounded-t-md">
            <span className="col-span-4 text-[11px] font-medium text-on-surface-variant uppercase">
              Document
            </span>
            <span className="col-span-2 text-[11px] font-medium text-on-surface-variant uppercase">
              Folder
            </span>
            <span className="col-span-1 text-[11px] font-medium text-on-surface-variant uppercase">
              Size
            </span>
            <span className="col-span-2 text-[11px] font-medium text-on-surface-variant uppercase">
              Uploaded
            </span>
            <span className="col-span-1 text-[11px] font-medium text-on-surface-variant uppercase">
              Status
            </span>
            <span className="col-span-2 text-[11px] font-medium text-on-surface-variant uppercase text-right">
              Actions
            </span>
          </div>
          <div className="divide-y divide-outline-variant">
            {filteredDocs.map((doc) => (
              <div
                key={doc.id}
                className="px-5 py-3 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-3 items-center hover:bg-moss-tint transition-colors relative"
              >
                <Link
                  href={`/documents/${doc.id}`}
                  className="md:col-span-4 flex items-center gap-2.5 min-w-0"
                >
                  <DocumentFileGlyph
                    fileType={doc.fileType}
                    status={doc.status}
                    className="w-4 h-4 shrink-0"
                  />
                  <span className="font-title text-sm font-semibold text-on-surface hover:text-primary truncate">
                    {doc.title}
                  </span>
                </Link>
                <div className="md:col-span-2 text-xs text-on-surface-variant truncate">
                  {doc.folderName}
                </div>
                <div className="md:col-span-1 font-mono text-xs text-on-surface-variant tabular-nums">
                  {doc.sizeLabel}
                </div>
                <div className="md:col-span-2 font-mono text-xs text-on-surface-variant tabular-nums">
                  {doc.uploadedAt}
                </div>
                <div className="md:col-span-1 flex">
                  <DocumentStatusBadge
                    status={doc.status}
                    progress={doc.progress}
                    errorMessage={doc.errorMessage}
                  />
                </div>
                <div className="md:col-span-2 flex items-center md:justify-end gap-1">
                  <Link
                    href={`/documents/${doc.id}`}
                    className="h-7 px-2.5 rounded border border-outline-variant bg-surface text-xs font-medium text-on-surface hover:bg-surface-container inline-flex items-center whitespace-nowrap"
                  >
                    Open
                  </Link>
                  {renderDocActionMenu(doc)}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDocs.map((doc) => (
            <div
              key={doc.id}
              className="bg-surface-container border border-outline-variant rounded-md p-4 flex flex-col justify-between gap-3 hover:border-secondary transition-colors relative"
            >
              <div className="flex items-start justify-between gap-2">
                <Link href={`/documents/${doc.id}`} className="flex items-start gap-2.5 min-w-0 flex-1">
                  <DocumentFileGlyph
                    fileType={doc.fileType}
                    status={doc.status}
                    className="w-4 h-4 shrink-0 mt-0.5"
                  />
                  <div className="min-w-0">
                    <h3 className="font-title text-sm font-semibold text-on-surface hover:text-primary truncate">
                      {doc.title}
                    </h3>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      {doc.folderName} · {doc.pageCount} pages
                    </p>
                  </div>
                </Link>
                <div className="shrink-0">{renderDocActionMenu(doc)}</div>
              </div>
              <div className="pt-2.5 border-t border-outline-variant flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                  {doc.sizeLabel} · {doc.uploadedAt}
                </span>
                <DocumentStatusBadge
                  status={doc.status}
                  progress={doc.progress}
                  errorMessage={doc.errorMessage}
                />
              </div>
            </div>
          ))}
        </section>
      )}
    </AppShell>
  );
}
