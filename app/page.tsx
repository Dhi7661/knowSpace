'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  FolderPlus,
  MessageSquare,
  NotebookPen,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import { useKnowSpace } from '@/components/KnowSpaceProvider';
import { FEATURES } from '@/lib/features';
import {
  ActivityGlyph,
  DocumentFileGlyph,
  DocumentStatusBadge,
  WorkspaceGlyph,
} from '@/components/WorkspaceIcon';

export default function DashboardPage() {
  const { user } = useAuth();
  const {
    accountSettings,
    workspaces,
    workspacesLoading,
    workspacesError,
    refreshWorkspaces,
    documents,
    activities,
    openUploadModal,
    openCreateWorkspaceModal,
    retryFailedDocument,
    completeProcessingDocument,
  } = useKnowSpace();

  const [showEmptyPreview, setShowEmptyPreview] = useState(false);

  const firstName = (user?.name || accountSettings.fullName).split(/\s+/)[0] || 'there';

  const workspaceDocCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const doc of documents) {
      map[doc.workspaceId] = (map[doc.workspaceId] || 0) + 1;
    }
    return map;
  }, [documents]);

  const featuredWorkspace = workspaces[0];
  const secondaryWorkspaces = workspaces.slice(1, 3);

  const recentDocuments = useMemo(() => {
    return [...documents]
      .sort((a, b) => b.sortTimestamp - a.sortTimestamp)
      .slice(0, 5);
  }, [documents]);

  const firstIndexedDocId =
    documents.find((d) => d.status === 'READY' || d.status === 'Indexed')?.id ||
    documents[0]?.id ||
    '';

  return (
    <AppShell breadcrumbs={[{ label: 'Dashboard' }]}>
      {/* 1. Welcome Section & 2. Quick Actions */}
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-outline-variant">
        <div className="flex flex-col gap-0.5">
          <h1 className="font-headline text-xl font-semibold text-on-surface tracking-tight">
            Good morning, {firstName}
          </h1>
          <p className="text-sm text-on-surface-variant">Pick up where you left off.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openUploadModal()}
            className="inline-flex items-center justify-center gap-2 h-9 px-3.5 rounded bg-primary text-on-primary text-[13px] font-medium hover:bg-primary-hover transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>Upload documents</span>
          </button>
          <button
            type="button"
            onClick={openCreateWorkspaceModal}
            className="inline-flex items-center justify-center gap-2 h-9 px-3.5 rounded bg-surface-container text-on-surface border border-outline-variant text-[13px] font-medium hover:bg-moss-tint transition-colors whitespace-nowrap shrink-0"
          >
            <FolderPlus className="w-4 h-4 shrink-0" />
            <span>Create workspace</span>
          </button>
          <Link
            href={`/documents/${firstIndexedDocId}`}
            className="inline-flex items-center justify-center gap-2 h-9 px-3.5 rounded bg-surface-container text-on-surface border border-outline-variant text-[13px] font-medium hover:bg-moss-tint transition-colors whitespace-nowrap shrink-0"
          >
            <MessageSquare className="w-4 h-4 shrink-0" />
            <span>Ask AI</span>
          </Link>
          {FEATURES.notes && (
            <Link
              href="/notes"
              className="inline-flex items-center justify-center gap-2 h-9 px-3.5 rounded bg-surface-container text-on-surface border border-outline-variant text-[13px] font-medium hover:bg-moss-tint transition-colors whitespace-nowrap shrink-0"
            >
              <NotebookPen className="w-4 h-4 shrink-0" />
              <span>Create notes</span>
            </Link>
          )}
        </div>
      </section>

      {/* Primary 12-Column Asymmetric Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (8 cols) */}
        <div className="lg:col-span-8 flex flex-col gap-6">
          {/* Your workspaces */}
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-base font-semibold text-on-surface">
                Your workspaces
              </h2>
              <Link
                href="/workspaces"
                className="text-xs font-medium text-primary hover:underline whitespace-nowrap"
              >
                View all
              </Link>
            </div>

            {workspacesLoading && workspaces.length === 0 ? (
              <div className="bg-surface-container border border-outline-variant rounded-md p-6 text-sm text-on-surface-variant">
                Loading workspaces...
              </div>
            ) : workspacesError ? (
              <div className="bg-error-container border border-outline-variant rounded-md p-5 flex items-center justify-between gap-3">
                <span className="text-xs text-on-error-container">{workspacesError}</span>
                <button
                  type="button"
                  onClick={() => void refreshWorkspaces()}
                  className="h-8 px-3 rounded bg-surface border border-outline-variant text-xs font-medium text-on-surface hover:bg-moss-tint"
                >
                  Retry
                </button>
              </div>
            ) : workspaces.length === 0 ? (
              <div className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="font-title text-sm font-semibold text-on-surface">
                    No workspaces yet
                  </h3>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Create your first workspace to organize documents and start asking questions.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openCreateWorkspaceModal}
                  className="h-9 px-4 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-hover whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  Create workspace
                </button>
              </div>
            ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
              {featuredWorkspace && (
                <Link
                  href={`/workspaces/${featuredWorkspace.id}`}
                  className="sm:col-span-2 bg-surface-container border border-outline-variant rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-moss-tint hover:border-secondary transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
                      <WorkspaceGlyph icon={featuredWorkspace.icon} className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex flex-col gap-0.5">
                      <h3 className="font-title text-sm font-semibold text-on-surface truncate">
                        {featuredWorkspace.name}
                      </h3>
                      <p className="text-[13px] text-on-surface-variant text-pretty">
                        {featuredWorkspace.description}
                      </p>
                    </div>
                  </div>
                  <div className="flex sm:flex-col sm:items-end justify-between gap-1 shrink-0 sm:pl-4 sm:border-l sm:border-outline-variant">
                    <span className="font-mono text-xs text-on-surface tabular-nums whitespace-nowrap">
                      {featuredWorkspace.documentCount ?? workspaceDocCounts[featuredWorkspace.id] ?? 0} documents
                    </span>
                    <span className="text-[11px] text-on-surface-variant whitespace-nowrap">
                      Updated {featuredWorkspace.updatedLabel}
                    </span>
                  </div>
                </Link>
              )}

              {secondaryWorkspaces.map((ws) => (
                <Link
                  key={ws.id}
                  href={`/workspaces/${ws.id}`}
                  className="h-full bg-surface-container border border-outline-variant rounded-md p-4 flex flex-col justify-between gap-3 hover:bg-moss-tint hover:border-secondary transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded flex items-center justify-center shrink-0 ${
                        ws.accentStyle === 'accent'
                          ? 'bg-accent-tint border border-aged-brass text-on-accent'
                          : 'bg-moss-tint border border-outline-variant text-primary'
                      }`}
                    >
                      <WorkspaceGlyph icon={ws.icon} className="w-4 h-4" />
                    </div>
                    <h3 className="font-title text-sm font-semibold text-on-surface truncate">
                      {ws.name}
                    </h3>
                  </div>
                  <div className="pt-2.5 border-t border-outline-variant flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                      {ws.documentCount ?? workspaceDocCounts[ws.id] ?? 0} documents
                    </span>
                    <span className="text-[11px] text-on-surface-variant">
                      Updated {ws.updatedLabel}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
            )}
          </section>

          {/* Recent Documents Table */}
          <section className="bg-surface-container border border-outline-variant rounded-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-outline-variant flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <h2 className="font-headline text-base font-semibold text-on-surface">
                  Recent documents
                </h2>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded-sm bg-moss-tint border border-outline-variant text-on-surface-variant tabular-nums">
                  {recentDocuments.length}
                </span>
              </div>
              <Link
                href="/documents"
                className="text-xs font-medium text-primary hover:underline inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>All documents</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="hidden md:grid grid-cols-12 gap-3 px-5 py-2.5 bg-surface-container-high border-b border-outline-variant">
              <span className="col-span-5 text-[11px] font-medium text-on-surface-variant uppercase">
                Document
              </span>
              <span className="col-span-3 text-[11px] font-medium text-on-surface-variant uppercase">
                Workspace
              </span>
              <span className="col-span-2 text-[11px] font-medium text-on-surface-variant uppercase">
                Modified
              </span>
              <span className="col-span-2 text-[11px] font-medium text-on-surface-variant uppercase text-right">
                Status
              </span>
            </div>

            <div className="divide-y divide-outline-variant">
              {recentDocuments.map((doc) => {
                const wsName =
                  workspaces.find((w) => w.id === doc.workspaceId)?.name || 'Workspace';
                return (
                  <div
                    key={doc.id}
                    className="px-5 py-3 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-3 items-center hover:bg-moss-tint transition-colors"
                  >
                    <div className="md:col-span-5 flex items-center gap-2.5 min-w-0">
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
                        {doc.errorMessage ? (
                          <span className="text-xs text-on-error-container block truncate">
                            {doc.errorMessage}
                          </span>
                        ) : (
                          <span className="font-mono text-[11px] text-on-surface-variant md:hidden">
                            {doc.fileType} · {wsName} · {doc.uploadedAt}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="hidden md:block md:col-span-3 min-w-0">
                      <Link
                        href={`/workspaces/${doc.workspaceId}`}
                        className="text-[13px] text-on-surface-variant hover:text-on-surface truncate block"
                      >
                        {wsName}
                      </Link>
                    </div>

                    <div className="hidden md:block md:col-span-2">
                      <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                        {doc.uploadedAt}
                      </span>
                    </div>

                    <div className="md:col-span-2 flex items-center md:justify-end gap-2">
                      {doc.status === 'Failed' || doc.status === 'FAILED' ? (
                        <button
                          type="button"
                          onClick={() => retryFailedDocument(doc.id)}
                          title={doc.errorMessage || 'Retry upload and index document'}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-error-container text-on-error-container text-xs font-medium hover:opacity-90 whitespace-nowrap"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Retry</span>
                        </button>
                      ) : doc.status === 'Processing' ? (
                        <button
                          type="button"
                          onClick={() => completeProcessingDocument(doc.id)}
                          title="Complete indexing now"
                          className="text-left"
                        >
                          <DocumentStatusBadge status={doc.status} progress={doc.progress} />
                        </button>
                      ) : (
                        <DocumentStatusBadge
                          status={doc.status}
                          progress={doc.progress}
                          errorMessage={doc.errorMessage}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right Column (4 cols) */}
        <div className="lg:col-span-4 flex flex-col gap-6">
          {/* Recent AI Activity */}
          <section className="bg-surface-container border border-outline-variant rounded-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-outline-variant flex items-center justify-between">
              <h2 className="font-headline text-base font-semibold text-on-surface">
                Recent AI activity
              </h2>
              <Link
                href="/history"
                className="text-xs font-medium text-primary hover:underline whitespace-nowrap"
              >
                Chat history
              </Link>
            </div>
            <div className="divide-y divide-outline-variant">
              {activities.slice(0, 4).map((act) => (
                <Link
                  key={act.id}
                  href={act.href}
                  className="px-5 py-3.5 flex items-start gap-3 hover:bg-moss-tint transition-colors"
                >
                  <ActivityGlyph
                    icon={act.icon}
                    className="w-4 h-4 text-primary shrink-0 mt-0.5"
                  />
                  <div className="min-w-0 flex flex-col gap-1">
                    <p className="text-[13px] text-on-surface text-pretty">{act.description}</p>
                    <div className="flex items-center gap-2">
                      {act.badgeText && (
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded-sm font-mono text-[11px] tabular-nums ${
                            act.badgeVariant === 'citation'
                              ? 'bg-accent-tint border border-aged-brass text-on-surface'
                              : 'bg-moss-tint border border-outline-variant text-on-surface'
                          }`}
                        >
                          {act.badgeText}
                        </span>
                      )}
                      <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                        {act.timeLabel}
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>

          {/* Study & Synthesis Quick Launcher / Empty State Reference */}
          <section className="bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-headline text-sm font-semibold text-on-surface">
                {showEmptyPreview ? 'Empty workspace guide' : 'Synthesis shortcuts'}
              </h2>
              <button
                type="button"
                onClick={() => setShowEmptyPreview((p) => !p)}
                className="text-[11px] font-medium text-primary hover:underline"
              >
                {showEmptyPreview ? 'Show shortcuts' : 'Empty guide'}
              </button>
            </div>

            {showEmptyPreview ? (
              <div className="p-4 rounded bg-surface border border-outline-variant flex flex-col items-start gap-2">
                <p className="text-sm font-semibold text-on-surface">No documents uploaded yet</p>
                <p className="text-xs text-on-surface-variant text-pretty">
                  Upload PDFs, Markdown notes, or research transcripts into a workspace to unlock
                  citation-grounded Q&A, quizzes, and flashcards.
                </p>
                <button
                  type="button"
                  onClick={() => openUploadModal()}
                  className="mt-1 h-8 px-3 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-hover"
                >
                  Upload first document
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <Link
                  href="/ai-tools/summarizer"
                  className="p-3 rounded bg-surface border border-outline-variant hover:bg-moss-tint transition-colors flex items-center justify-between"
                >
                  <span className="text-xs font-medium text-on-surface">
                    Document Summarizer
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-on-surface-variant" />
                </Link>
                <Link
                  href="/ai-tools/compare"
                  className="p-3 rounded bg-surface border border-outline-variant hover:bg-moss-tint transition-colors flex items-center justify-between"
                >
                  <span className="text-xs font-medium text-on-surface">
                    Compare Q3 vs Q4 Reports
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-on-surface-variant" />
                </Link>
                <Link
                  href="/ai-tools/flashcards"
                  className="p-3 rounded bg-surface border border-outline-variant hover:bg-moss-tint transition-colors flex items-center justify-between"
                >
                  <span className="text-xs font-medium text-on-surface">
                    Review ML Flashcard Deck
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-on-surface-variant" />
                </Link>
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
