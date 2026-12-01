'use client';

import React, { useState } from 'react';
import { CheckCircle2, FileText, Upload, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useKnowSpace } from './KnowSpaceProvider';
import { DocumentFileType, DocumentItem, DocumentPage } from '@/lib/types';

export function parseRawTextIntoPages(title: string, rawText: string): DocumentPage[] {
  const cleaned = rawText.replace(/\r\n/g, '\n').trim();
  if (!cleaned) {
    return [
      {
        pageNumber: 1,
        sectionTitle: '1. Document Overview',
        paragraphs: [
          `${title} was indexed into KnowSpace AI. Ask questions or generate summaries, flashcards, and quizzes from its contents.`,
        ],
      },
    ];
  }

  const rawParagraphs = cleaned
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const pages: DocumentPage[] = [];
  let currentParas: string[] = [];
  let charCount = 0;

  for (const para of rawParagraphs) {
    currentParas.push(para);
    charCount += para.length;
    if (charCount >= 1200 || currentParas.length >= 4) {
      pages.push({
        pageNumber: pages.length + 1,
        sectionTitle:
          pages.length === 0 ? '1. Introduction & Overview' : `${pages.length + 1}. Section ${pages.length + 1}`,
        paragraphs: currentParas,
      });
      currentParas = [];
      charCount = 0;
    }
  }

  if (currentParas.length > 0) {
    pages.push({
      pageNumber: pages.length + 1,
      sectionTitle:
        pages.length === 0 ? '1. Document Content' : `${pages.length + 1}. Section ${pages.length + 1}`,
      paragraphs: currentParas,
    });
  }

  return pages.slice(0, 20);
}

export function inferFileType(filename: string): DocumentFileType {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'MD';
  if (lower.endsWith('.docx') || lower.endsWith('.doc')) return 'DOCX';
  if (lower.endsWith('.txt') || lower.endsWith('.csv') || lower.endsWith('.json')) return 'TXT';
  return 'PDF';
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function UploadModal() {
  const {
    isUploadModalOpen,
    uploadDefaultWorkspaceId,
    closeUploadModal,
    workspaces,
    addDocument,
  } = useKnowSpace();

  const [mode, setMode] = useState<'file' | 'paste'>('file');
  const [workspaceOverride, setWorkspaceOverride] = useState<string | null>(null);
  const [folderOverride, setFolderOverride] = useState<string | null>(null);
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteContent, setPasteContent] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  const workspaceId =
    workspaceOverride ?? uploadDefaultWorkspaceId ?? workspaces[0]?.id ?? 'ws-product';
  const currentWorkspace = workspaces.find((w) => w.id === workspaceId) || workspaces[0];
  const folderName = folderOverride ?? currentWorkspace?.folders[0]?.name ?? 'General';

  const handleClose = () => {
    setWorkspaceOverride(null);
    setFolderOverride(null);
    setSelectedFiles([]);
    setPasteTitle('');
    setPasteContent('');
    setIsProcessing(false);
    closeUploadModal();
  };

  const handleWorkspaceChange = (newWsId: string) => {
    setWorkspaceOverride(newWsId);
    const ws = workspaces.find((w) => w.id === newWsId);
    setFolderOverride(ws?.folders[0]?.name || 'General');
  };

  const setFolderName = (name: string) => setFolderOverride(name);

  const handleFilesAdded = (files: FileList | null) => {
    if (!files) return;
    setSelectedFiles((prev) => [...prev, ...Array.from(files)]);
  };

  const handleUploadFiles = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isProcessing) return;

    if (mode === 'paste') {
      if (!pasteTitle.trim() || !pasteContent.trim()) return;
      setIsProcessing(true);
      const title = pasteTitle.trim().includes('.')
        ? pasteTitle.trim()
        : `${pasteTitle.trim()}.md`;
      const pages = parseRawTextIntoPages(title, pasteContent);
      const bytes = new Blob([pasteContent]).size;
      const doc: DocumentItem = {
        id: `doc-${Date.now()}`,
        title,
        fileType: inferFileType(title),
        workspaceId,
        folderName,
        sizeLabel: formatBytes(bytes),
        sizeBytes: bytes,
        uploadedAt: 'Just now',
        sortTimestamp: Date.now(),
        status: 'Indexed',
        pageCount: pages.length,
        headerSubtitle: `${title} · Uploaded Note`,
        pages,
      };
      addDocument(doc);
      handleClose();
      return;
    }

    if (selectedFiles.length === 0) return;
    setIsProcessing(true);

    for (const file of selectedFiles) {
      let text = '';
      const lower = file.name.toLowerCase();
      if (
        lower.endsWith('.txt') ||
        lower.endsWith('.md') ||
        lower.endsWith('.csv') ||
        lower.endsWith('.json')
      ) {
        text = await file.text();
      } else {
        const raw = await file.text();
        const printableMatches = raw.match(/[A-Za-z0-9 ,.;:!?'"()\-/%]{25,}/g);
        text =
          printableMatches && printableMatches.length > 0
            ? printableMatches.slice(0, 24).join('\n\n')
            : `${file.name} uploaded to ${currentWorkspace?.name || 'Workspace'} (${formatBytes(file.size)}).\n\nDocument indexed and ready for citation-grounded Q&A, summarization, and study tools.`;
      }

      const pages = parseRawTextIntoPages(file.name, text);
      const doc: DocumentItem = {
        id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: file.name,
        fileType: inferFileType(file.name),
        workspaceId,
        folderName,
        sizeLabel: formatBytes(file.size),
        sizeBytes: file.size,
        uploadedAt: 'Just now',
        sortTimestamp: Date.now(),
        status: 'Indexed',
        pageCount: pages.length,
        headerSubtitle: `${file.name} · ${currentWorkspace?.name || 'KnowSpace'}`,
        pages,
      };
      addDocument(doc);
    }

    handleClose();
  };

  return (
    <AnimatePresence>
      {isUploadModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleClose}
            className="fixed inset-0 bg-midnight-botanical/50"
          />
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 w-full max-w-lg bg-surface-container border border-outline-variant rounded-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-outline-variant flex items-center justify-between">
              <div>
                <h2
                  id="upload-modal-title"
                  className="font-headline text-base font-semibold text-on-surface"
                >
                  Upload documents
                </h2>
                <p className="text-xs text-on-surface-variant">
                  Index files or research excerpts into your citation workspace.
                </p>
              </div>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close upload dialog"
                className="w-8 h-8 rounded flex items-center justify-center text-on-surface-variant hover:bg-moss-tint hover:text-on-surface"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUploadFiles} className="p-5 flex flex-col gap-4">
              {/* Mode switcher */}
              <div className="flex items-center gap-1 p-1 rounded bg-surface-container-high border border-outline-variant">
                <button
                  type="button"
                  onClick={() => setMode('file')}
                  className={`flex-1 py-1.5 px-3 rounded-sm text-xs font-medium transition-colors ${
                    mode === 'file'
                      ? 'bg-surface-container text-on-surface border border-outline-variant'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Upload files
                </button>
                <button
                  type="button"
                  onClick={() => setMode('paste')}
                  className={`flex-1 py-1.5 px-3 rounded-sm text-xs font-medium transition-colors ${
                    mode === 'paste'
                      ? 'bg-surface-container text-on-surface border border-outline-variant'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Paste document text
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-on-surface-variant">Workspace</span>
                  <select
                    value={workspaceId}
                    onChange={(e) => handleWorkspaceChange(e.target.value)}
                    className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
                  >
                    {workspaces.map((ws) => (
                      <option key={ws.id} value={ws.id}>
                        {ws.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-on-surface-variant">Folder</span>
                  <select
                    value={folderName}
                    onChange={(e) => setFolderName(e.target.value)}
                    className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
                  >
                    {(currentWorkspace?.folders || [{ id: 'gen', name: 'General' }]).map((f) => (
                      <option key={f.id} value={f.name}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {mode === 'file' ? (
                <div className="flex flex-col gap-3">
                  <label
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      handleFilesAdded(e.dataTransfer.files);
                    }}
                    className={`border border-dashed rounded-md p-6 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors ${
                      isDragging
                        ? 'border-primary bg-moss-tint'
                        : 'border-outline bg-surface hover:bg-moss-tint/60'
                    }`}
                  >
                    <div className="w-10 h-10 rounded bg-moss-tint border border-outline-variant flex items-center justify-center text-primary">
                      <Upload className="w-5 h-5" />
                    </div>
                    <p className="text-sm font-medium text-on-surface text-center">
                      Drop PDF, DOCX, Markdown, or TXT files here
                    </p>
                    <p className="text-xs text-on-surface-variant text-center">
                      or click to browse from your device
                    </p>
                    <input
                      type="file"
                      multiple
                      accept=".pdf,.docx,.doc,.md,.txt,.csv,.json"
                      onChange={(e) => handleFilesAdded(e.target.files)}
                      className="sr-only"
                    />
                  </label>

                  {selectedFiles.length > 0 && (
                    <div className="border border-outline-variant rounded bg-surface divide-y divide-outline-variant max-h-36 overflow-y-auto">
                      {selectedFiles.map((file, idx) => (
                        <div
                          key={`${file.name}-${idx}`}
                          className="px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="w-4 h-4 text-primary shrink-0" />
                            <span className="text-xs font-medium text-on-surface truncate">
                              {file.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                              {formatBytes(file.size)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedFiles((prev) => prev.filter((_, i) => i !== idx))
                              }
                              aria-label={`Remove ${file.name}`}
                              className="text-on-surface-variant hover:text-error"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium text-on-surface-variant">
                      Document title
                    </span>
                    <input
                      type="text"
                      required
                      value={pasteTitle}
                      onChange={(e) => setPasteTitle(e.target.value)}
                      placeholder="e.g. Q1 Competitive Benchmark Notes.md"
                      className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-secondary"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium text-on-surface-variant">
                      Document text
                    </span>
                    <textarea
                      required
                      rows={5}
                      value={pasteContent}
                      onChange={(e) => setPasteContent(e.target.value)}
                      placeholder="Paste paragraphs, findings, or transcripts to index into pages..."
                      className="p-3 rounded bg-surface border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-secondary resize-y"
                    />
                  </label>
                </div>
              )}

              <div className="pt-2 border-t border-outline-variant flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="h-9 px-3.5 rounded border border-outline-variant bg-surface text-sm font-medium text-on-surface hover:bg-moss-tint"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    isProcessing ||
                    (mode === 'file' ? selectedFiles.length === 0 : !pasteTitle.trim() || !pasteContent.trim())
                  }
                  className="h-9 px-4 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-hover disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isProcessing ? 'Indexing...' : 'Index into workspace'}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
