'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  MoreHorizontal,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import { useKnowSpace } from '@/components/KnowSpaceProvider';
import { DocumentFileGlyph, DocumentStatusBadge } from '@/components/WorkspaceIcon';

export default function DocumentLibraryPage() {
  const { user } = useAuth();
  const {
    documents,
    documentsLoading,
    documentsError,
    refreshDocuments,
    workspaces,
    uploadDocument,
    retryFailedDocument,
    deleteDocument,
    showToast,
  } = useKnowSpace();

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [workspaceFilter, setWorkspaceFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'recent' | 'title' | 'size'>('recent');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Side Upload Panel State
  const [uploadWsOverride, setUploadWsOverride] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [sideError, setSideError] = useState<string | null>(null);

  const uploadWsId = uploadWsOverride ?? workspaces[0]?.id ?? '';

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = documents.filter((d) => {
      if (typeFilter !== 'ALL' && d.fileType !== typeFilter) return false;
      if (workspaceFilter !== 'ALL' && d.workspaceId !== workspaceFilter) return false;
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
      if (q && !d.title.toLowerCase().includes(q)) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'size') return b.sizeBytes - a.sizeBytes;
      return b.sortTimestamp - a.sortTimestamp;
    });
  }, [documents, query, typeFilter, workspaceFilter, statusFilter, sortBy]);

  const queueDocs = useMemo(
    () =>
      documents.filter(
        (d) =>
          d.status === 'QUEUED' ||
          d.status === 'EXTRACTING' ||
          d.status === 'EMBEDDING' ||
          d.status === 'FAILED' ||
          d.status === 'Processing' ||
          d.status === 'Failed'
      ),
    [documents]
  );

  const handleSideFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || isUploading) return;
    if (!uploadWsId) {
      setSideError('Create a workspace before uploading documents.');
      return;
    }
    setSideError(null);
    setIsUploading(true);
    try {
      for (const file of Array.from(files)) {
        await uploadDocument(uploadWsId, file);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      setSideError(msg);
      showToast(msg, 'error');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <AppShell breadcrumbs={[{ label: 'Documents' }]}>
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-outline-variant">
        <div>
          <h1 className="font-headline text-xl font-semibold text-on-surface tracking-tight">
            Document Library
          </h1>
          <p className="text-sm text-on-surface-variant">
            Browse, filter, and manage all indexed files across your workspaces.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <Link
            href="/search"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded border border-outline-variant bg-surface-container text-xs font-medium text-primary hover:bg-moss-tint whitespace-nowrap"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Forgot name? Find by contents</span>
          </Link>
          <span className="font-mono text-xs px-2.5 py-1 rounded bg-surface-container border border-outline-variant text-on-surface tabular-nums">
            {documents.length} documents
          </span>
        </div>
      </section>

      {/* Filter Bar */}
      <section className="bg-surface-container border border-outline-variant rounded-md p-3.5 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex items-center flex-1">
          <Search className="w-4 h-4 text-on-surface-variant absolute left-3 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by document name..."
            className="w-full h-9 pl-9 pr-3 rounded bg-surface border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-secondary"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by file type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-9 px-3 rounded bg-surface border border-outline-variant text-xs text-on-surface"
          >
            <option value="ALL">All types</option>
            <option value="PDF">PDF</option>
            <option value="DOCX">DOCX</option>
            <option value="MD">MD</option>
            <option value="TXT">TXT</option>
          </select>

          <select
            aria-label="Filter by workspace"
            value={workspaceFilter}
            onChange={(e) => setWorkspaceFilter(e.target.value)}
            className="h-9 px-3 rounded bg-surface border border-outline-variant text-xs text-on-surface"
          >
            <option value="ALL">All workspaces</option>
            {workspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 rounded bg-surface border border-outline-variant text-xs text-on-surface"
          >
            <option value="ALL">All statuses</option>
            <option value="QUEUED">QUEUED</option>
            <option value="EXTRACTING">EXTRACTING</option>
            <option value="EMBEDDING">EMBEDDING</option>
            <option value="READY">READY</option>
            <option value="FAILED">FAILED</option>
          </select>

          <select
            aria-label="Sort documents"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'recent' | 'title' | 'size')}
            className="h-9 px-3 rounded bg-surface border border-outline-variant text-xs text-on-surface"
          >
            <option value="recent">Sort: Newest</option>
            <option value="title">Sort: Name</option>
            <option value="size">Sort: Size</option>
          </select>
        </div>
      </section>

      {/* 8-col Library Table + 4-col Upload Side Panel */}
      {user?.email === 'demo@knowspace.app' && (
        <div className="px-4 py-2.5 rounded-md bg-moss-tint/60 border border-outline-variant text-xs text-on-surface-variant">
          <strong>Demo protection active:</strong> Deleting preloaded sample documents in{' '}
          <span className="font-medium text-on-surface">KnowSpace Sample Library</span> is
          prohibited in the shared demo account.
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 bg-surface-container border border-outline-variant rounded-md overflow-visible">
          <div className="hidden md:grid grid-cols-12 gap-3 px-5 py-2.5 bg-surface-container-high border-b border-outline-variant rounded-t-md">
            <span className="col-span-4 text-[11px] font-medium text-on-surface-variant uppercase">
              Document
            </span>
            <span className="col-span-3 text-[11px] font-medium text-on-surface-variant uppercase">
              Workspace
            </span>
            <span className="col-span-1 text-[11px] font-medium text-on-surface-variant uppercase">
              Size
            </span>
            <span className="col-span-2 text-[11px] font-medium text-on-surface-variant uppercase">
              Status
            </span>
            <span className="col-span-2 text-[11px] font-medium text-on-surface-variant uppercase text-right">
              Actions
            </span>
          </div>

          {documentsLoading && documents.length === 0 ? (
            <div className="p-8 text-center text-sm text-on-surface-variant">
              Loading documents...
            </div>
          ) : documentsError ? (
            <div className="p-6 flex items-center justify-between gap-3 bg-error-container">
              <span className="text-xs text-on-error-container">{documentsError}</span>
              <button
                type="button"
                onClick={() => void refreshDocuments()}
                className="h-8 px-3 rounded bg-surface border border-outline-variant text-xs font-medium text-on-surface hover:bg-moss-tint"
              >
                Retry
              </button>
            </div>
          ) : filteredDocs.length === 0 ? (
            <div className="p-8 text-center text-sm text-on-surface-variant">
              {documents.length === 0
                ? 'No documents uploaded yet. Upload a PDF, DOCX, Markdown, or TXT file to get started.'
                : 'No documents match your active filters.'}
            </div>
          ) : (
            <div className="divide-y divide-outline-variant">
              {filteredDocs.map((doc) => {
                const wsName =
                  workspaces.find((w) => w.id === doc.workspaceId)?.name || 'Workspace';
                return (
                  <div
                    key={doc.id}
                    className="px-5 py-3 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-3 items-center hover:bg-moss-tint transition-colors relative"
                  >
                    <div className="md:col-span-4 flex items-center gap-2.5 min-w-0">
                      <DocumentFileGlyph
                        fileType={doc.fileType}
                        status={doc.status}
                        className="w-4 h-4 shrink-0"
                      />
                      <div className="min-w-0">
                        <Link
                          href={`/documents/${doc.id}`}
                          className="font-title text-sm font-semibold text-on-surface hover:text-primary block truncate"
                        >
                          {doc.title}
                        </Link>
                        <span className="font-mono text-[11px] text-on-surface-variant">
                          {doc.fileType} · {doc.pageCount}p · {doc.uploadedAt}
                        </span>
                      </div>
                    </div>

                    <div className="md:col-span-3 min-w-0">
                      <Link
                        href={`/workspaces/${doc.workspaceId}`}
                        className="text-xs text-on-surface-variant hover:text-on-surface truncate block"
                      >
                        {wsName}
                      </Link>
                    </div>

                    <div className="md:col-span-1 font-mono text-xs text-on-surface-variant tabular-nums">
                      {doc.sizeLabel}
                    </div>

                    <div className="md:col-span-2">
                      <DocumentStatusBadge
                        status={doc.status}
                        progress={doc.progress}
                        errorMessage={doc.errorMessage}
                      />
                    </div>

                    <div className="md:col-span-2 flex items-center md:justify-end gap-1 relative">
                      <Link
                        href={`/documents/${doc.id}`}
                        className="h-7 px-2.5 rounded border border-outline-variant bg-surface text-xs font-medium text-on-surface hover:bg-surface-container inline-flex items-center whitespace-nowrap"
                      >
                        Open
                      </Link>
                      <button
                        type="button"
                        onClick={() =>
                          setOpenMenuId((curr) => (curr === doc.id ? null : doc.id))
                        }
                        aria-label={`More actions for ${doc.title}`}
                        className="w-7 h-7 rounded flex items-center justify-center text-on-surface-variant hover:bg-surface"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>

                      {openMenuId === doc.id && (
                        <div className="absolute right-0 top-9 w-44 bg-surface-container border border-outline-variant rounded-md z-20 p-1 flex flex-col">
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
                          {user?.email === 'demo@knowspace.app' &&
                          wsName === 'KnowSpace Sample Library' ? (
                            <button
                              type="button"
                              disabled
                              title="Prohibited in the shared demo library"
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
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right 4 cols: Upload Side Panel & Queue */}
        <aside className="lg:col-span-4 flex flex-col gap-5">
          <div className="bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-4">
            <div>
              <h2 className="font-headline text-base font-semibold text-on-surface">
                Quick upload
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Drop files directly into a workspace to index pages.
              </p>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-on-surface-variant">
                Destination workspace
              </span>
              <select
                value={uploadWsId}
                onChange={(e) => setUploadWsOverride(e.target.value)}
                className="h-9 px-3 rounded bg-surface border border-outline-variant text-xs text-on-surface focus:outline-none focus:border-secondary"
              >
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name}
                  </option>
                ))}
              </select>
            </label>

            <label
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                handleSideFiles(e.dataTransfer.files);
              }}
              className={`border border-dashed rounded-md p-6 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors ${
                isDragging
                  ? 'border-primary bg-moss-tint'
                  : 'border-outline bg-surface hover:bg-moss-tint/60'
              }`}
            >
              <Upload className="w-5 h-5 text-primary" />
              <span className="text-xs font-medium text-on-surface text-center">
                Drop PDF, DOCX, MD, or TXT files
              </span>
              <span className="text-[11px] text-on-surface-variant">
                or click to select files
              </span>
              <input
                type="file"
                multiple
                accept=".pdf,.docx,.md,.txt"
                onChange={(e) => void handleSideFiles(e.target.files)}
                className="sr-only"
              />
            </label>
            {sideError && (
              <div className="p-2.5 rounded bg-error-container text-xs text-on-error-container">
                {sideError}
              </div>
            )}
          </div>

          {/* Indexing Queue */}
          <div className="bg-surface-container border border-outline-variant rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-outline-variant flex items-center justify-between">
              <h2 className="font-headline text-sm font-semibold text-on-surface">
                Indexing queue
              </h2>
              <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                {queueDocs.length} active
              </span>
            </div>
            <div className="divide-y divide-outline-variant">
              {queueDocs.length === 0 ? (
                <div className="p-4 flex items-center gap-2 text-xs text-on-surface-variant">
                  <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                  <span>All uploaded documents are indexed and searchable.</span>
                </div>
              ) : (
                queueDocs.map((doc) => (
                  <div key={doc.id} className="p-4 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-on-surface truncate">
                        {doc.title}
                      </span>
                      <DocumentStatusBadge
                        status={doc.status}
                        progress={doc.progress}
                        errorMessage={doc.errorMessage}
                      />
                    </div>
                    {doc.status === 'FAILED' || doc.status === 'Failed' ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-on-error-container">
                          {doc.errorMessage || 'Processing failed'}
                        </span>
                        <button
                          type="button"
                          onClick={() => retryFailedDocument(doc.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-surface border border-outline-variant text-[11px] font-medium text-on-surface hover:bg-moss-tint shrink-0"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Retry</span>
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-on-surface-variant">
                          {doc.status === 'QUEUED'
                            ? 'Waiting in queue (extraction runs in M4)'
                            : 'Processing document...'}
                        </span>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>
    </AppShell>
  );
}
