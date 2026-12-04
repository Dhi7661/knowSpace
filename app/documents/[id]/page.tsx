'use client';

import React, { Suspense, use, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowUp,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Download,
  Hourglass,
  Maximize2,
  MessageSquare,
  Minus,
  Paperclip,
  Plus,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { AiUnavailable } from '@/components/AiUnavailable';
import { useKnowSpace } from '@/components/KnowSpaceProvider';
import { DocumentStatusBadge } from '@/components/WorkspaceIcon';
import { ChatMessage, CitationRef } from '@/lib/types';

const SUGGESTED_QUESTIONS = [
  'Summarise the key findings.',
  'What are the main recommendations?',
  'Explain the methodology.',
  'Find important statistics.',
];

function DocumentReaderInner({ id }: { id: string }) {
  const searchParams = useSearchParams();
  const initialChatId = searchParams.get('chatId');
  const initialPageParam = Number(searchParams.get('page') || '0');

  const {
    documents,
    workspaces,
    chats,
    aiSettings,
    createChatThread,
    appendChatMessages,
    addBookmark,
    retryFailedDocument,
    recordQuestionAsked,
    showToast,
  } = useKnowSpace();

  const doc = useMemo(
    () => documents.find((d) => d.id === id) || documents[0],
    [documents, id]
  );

  const workspace = useMemo(
    () => workspaces.find((w) => w.id === doc?.workspaceId),
    [workspaces, doc?.workspaceId]
  );

  const docChats = useMemo(
    () => chats.filter((c) => c.documentId === doc?.id),
    [chats, doc?.id]
  );

  const defaultPage = useMemo(() => {
    if (!doc) return 1;
    if (initialPageParam >= 1 && initialPageParam <= doc.pages.length) {
      return initialPageParam;
    }
    return doc.pages.find((p) => p.highlightedCitation)?.pageNumber || 1;
  }, [doc, initialPageParam]);

  const [pageState, setPageState] = useState<{ docId: string; page: number } | null>(null);
  const currentPage =
    pageState && pageState.docId === doc?.id ? pageState.page : defaultPage;
  const setCurrentPage = (next: number | ((prev: number) => number)) => {
    const resolved = typeof next === 'function' ? next(currentPage) : next;
    setPageState({ docId: doc?.id || '', page: resolved });
  };

  const [zoomPercent, setZoomPercent] = useState(100);
  const [fitWidth, setFitWidth] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<'doc' | 'chat' | 'history'>('doc');

  const [chatState, setChatState] = useState<{ docId: string; chatId: string | null } | null>(
    null
  );
  const defaultChatId = useMemo(() => {
    if (initialChatId && chats.some((c) => c.id === initialChatId)) {
      return initialChatId;
    }
    return docChats[0]?.id || null;
  }, [initialChatId, chats, docChats]);

  const activeChatId =
    chatState && chatState.docId === doc?.id ? chatState.chatId : defaultChatId;
  const setActiveChatId = (cid: string | null) =>
    setChatState({ docId: doc?.id || '', chatId: cid });

  const [selectedModel, setSelectedModel] = useState<'gemini-4-hydrogen' | 'gemini-3.1-flash-lite'>(
    aiSettings.defaultModel
  );
  const [scopeMode, setScopeMode] = useState<'full' | 'page'>('full');
  const [inputText, setInputText] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorState, setErrorState] = useState<{ message: string; lastQuestion: string } | null>(
    null
  );
  const [citationOverride, setCitationOverride] = useState<{
    threadId: string | null;
    citation: CitationRef | null;
  } | null>(null);
  const [highlightPulsePage, setHighlightPulsePage] = useState<number | null>(null);

  const activeThread = useMemo(
    () => chats.find((c) => c.id === activeChatId) || null,
    [chats, activeChatId]
  );

  const defaultCitation = useMemo(() => {
    if (!activeThread) return null;
    const lastWithCitation = [...activeThread.messages]
      .reverse()
      .find((m) => m.citations && m.citations.length > 0);
    return lastWithCitation?.citations?.[0] || null;
  }, [activeThread]);

  const selectedCitation =
    citationOverride && citationOverride.threadId === activeChatId
      ? citationOverride.citation
      : defaultCitation;
  const setSelectedCitation = (citation: CitationRef | null) =>
    setCitationOverride({ threadId: activeChatId, citation });

  if (!doc) {
    return (
      <AppShell breadcrumbs={[{ label: 'Documents', href: '/documents' }, { label: 'Not found' }]}>
        <div className="bg-surface-container border border-outline-variant rounded-md p-8 text-center">
          <p className="text-sm text-on-surface-variant">Document not found.</p>
          <Link href="/documents" className="text-xs font-medium text-primary hover:underline mt-2 inline-block">
            Return to Document Library
          </Link>
        </div>
      </AppShell>
    );
  }

  const totalPages = Math.max(1, doc.pages.length);
  const pageData = doc.pages.find((p) => p.pageNumber === currentPage) || doc.pages[0];

  const handleCitationClick = (cit: CitationRef) => {
    const targetPage = Math.min(Math.max(1, cit.pageNumber), totalPages);
    setCurrentPage(targetPage);
    setSelectedCitation(cit);
    setHighlightPulsePage(targetPage);
    setMobilePanel('doc');
  };

  const handleDownload = () => {
    if (doc.pages.length === 0) {
      const a = document.createElement('a');
      a.href = `/api/documents/${encodeURIComponent(doc.id)}/file`;
      a.download = doc.title;
      a.click();
      showToast(`Downloading ${doc.title}`);
      return;
    }

    const fullText = doc.pages
      .map(
        (p) =>
          `## Page ${p.pageNumber}: ${p.sectionTitle}\n\n${p.paragraphs.join('\n\n')}` +
          (p.highlightedCitation ? `\n\n> ${p.highlightedCitation.text}` : '')
      )
      .join('\n\n---\n\n');
    const blob = new Blob([`# ${doc.title}\n\n${fullText}`], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doc.title.replace(/\.[^.]+$/, '')}.md`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Downloaded ${doc.title} excerpt`);
  };

  const handleNewChat = () => {
    const created = createChatThread(doc.id, `New chat on ${doc.title}`);
    setActiveChatId(created.id);
    setErrorState(null);
    setSelectedCitation(null);
  };

  const submitQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed) return;
    setInputText('');
    setErrorState({
      message: 'This feature is not available yet.',
      lastQuestion: trimmed,
    });
  };

  return (
    <AppShell
      noMainPadding
      breadcrumbs={[
        { label: 'Documents', href: '/documents' },
        { label: doc.title },
      ]}
      readerSidebarContext={{
        workspaceName: workspace?.name || 'Workspace',
        documentTitle: doc.title,
        documentId: doc.id,
        activeChatId: activeChatId || undefined,
        onSelectChat: (cid) => {
          setActiveChatId(cid);
          setErrorState(null);
          setMobilePanel('chat');
        },
      }}
    >
      {/* Mobile Panel Switcher */}
      <div
        className="lg:hidden bg-surface-container border-b border-outline-variant px-4 py-2 flex items-center gap-2"
        role="tablist"
        aria-label="Reader panels"
      >
        {(['doc', 'chat', 'history'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setMobilePanel(tab)}
            className={`flex-1 py-1.5 px-3 rounded text-xs font-medium transition-colors ${
              mobilePanel === tab
                ? 'bg-primary text-on-primary'
                : 'bg-surface text-on-surface-variant'
            }`}
          >
            {tab === 'doc' ? 'Document' : tab === 'chat' ? 'AI chat' : 'History'}
          </button>
        ))}
      </div>

      <div className="flex-1 min-w-0 flex flex-col lg:flex-row">
        {/* CENTER AREA: Document Reader */}
        <section
          className={`${
            mobilePanel === 'doc' ? 'flex' : 'hidden lg:flex'
          } flex-1 min-w-0 flex-col bg-surface`}
        >
          {/* Reader Toolbar */}
          <div className="bg-surface-container border-b border-outline-variant px-4 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
                className="w-8 h-8 rounded border border-outline-variant bg-surface flex items-center justify-center text-on-surface hover:bg-moss-tint disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-mono text-xs text-on-surface tabular-nums px-1.5 whitespace-nowrap">
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Next page"
                className="w-8 h-8 rounded border border-outline-variant bg-surface flex items-center justify-center text-on-surface hover:bg-moss-tint disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center border border-outline-variant rounded bg-surface">
                <button
                  type="button"
                  onClick={() => {
                    setFitWidth(false);
                    setZoomPercent((z) => Math.max(75, z - 10));
                  }}
                  aria-label="Zoom out"
                  className="w-7 h-7 flex items-center justify-center text-on-surface-variant hover:text-on-surface"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono text-[11px] text-on-surface px-2 tabular-nums">
                  {fitWidth ? 'Fit' : `${zoomPercent}%`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setFitWidth(false);
                    setZoomPercent((z) => Math.min(130, z + 10));
                  }}
                  aria-label="Zoom in"
                  className="w-7 h-7 flex items-center justify-center text-on-surface-variant hover:text-on-surface"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setFitWidth((p) => !p)}
                className={`hidden sm:inline-flex items-center gap-1 h-7 px-2.5 rounded border text-[11px] font-medium whitespace-nowrap ${
                  fitWidth
                    ? 'bg-moss-selected border-secondary text-on-surface'
                    : 'border-outline-variant bg-surface text-on-surface hover:bg-moss-tint'
                }`}
              >
                <Maximize2 className="w-3 h-3" />
                <span>Fit width</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  addBookmark({
                    documentId: doc.id,
                    documentTitle: doc.title,
                    pageNumber: currentPage,
                    excerpt:
                      pageData?.highlightedCitation?.text ||
                      pageData?.paragraphs[0]?.slice(0, 140) ||
                      doc.title,
                  })
                }
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-outline-variant bg-surface text-[11px] font-medium text-on-surface hover:bg-moss-tint whitespace-nowrap"
              >
                <Bookmark className="w-3 h-3" />
                <span className="hidden sm:inline">Bookmark</span>
              </button>

              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-outline-variant bg-surface text-[11px] font-medium text-on-surface hover:bg-moss-tint whitespace-nowrap"
              >
                <Download className="w-3 h-3" />
                <span className="hidden sm:inline">Download</span>
              </button>
            </div>
          </div>

          {/* Reader Body: Outline Rail + Page Canvas */}
          <div className="flex-1 min-w-0 flex">
            {/* Outline & Pages Rail */}
            <aside
              aria-label="Document outline"
              className="hidden xl:flex w-48 shrink-0 border-r border-outline-variant bg-surface-container-low p-3 flex-col gap-4"
            >
              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-on-surface-variant uppercase px-2">
                  Outline
                </span>
                {doc.pages.map((p) => (
                  <button
                    key={p.pageNumber}
                    type="button"
                    onClick={() => setCurrentPage(p.pageNumber)}
                    className={`text-left px-2 py-1.5 rounded text-xs truncate transition-colors ${
                      p.pageNumber === currentPage
                        ? 'bg-moss-selected text-on-surface font-medium'
                        : 'text-on-surface-variant hover:bg-moss-tint'
                    }`}
                  >
                    {p.sectionTitle}
                  </button>
                ))}
              </div>

              <div className="pt-3 border-t border-outline-variant flex flex-col gap-2">
                <span className="text-[11px] font-medium text-on-surface-variant uppercase px-2">
                  Pages
                </span>
                <div className="grid grid-cols-2 gap-2 px-1">
                  {doc.pages.map((p) => (
                    <button
                      key={p.pageNumber}
                      type="button"
                      onClick={() => setCurrentPage(p.pageNumber)}
                      className={`h-12 rounded-sm bg-surface-container flex items-center justify-center font-mono text-[11px] transition-colors ${
                        p.pageNumber === currentPage
                          ? 'border-2 border-primary text-on-surface font-medium'
                          : 'border border-outline-variant text-on-surface-variant hover:border-secondary'
                      }`}
                    >
                      p. {p.pageNumber}
                    </button>
                  ))}
                </div>
              </div>
            </aside>

            {/* Page Canvas */}
            <div className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 flex justify-center overflow-y-auto">
              {!pageData ? (
                <article className="bg-surface-container border border-outline-variant rounded-md p-6 sm:p-8 lg:p-10 max-w-2xl w-full flex flex-col gap-5 self-start">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-outline-variant">
                    <span className="font-mono text-[11px] text-on-surface-variant uppercase truncate">
                      {doc.headerSubtitle}
                    </span>
                    <DocumentStatusBadge
                      status={doc.status}
                      progress={doc.progress}
                      errorMessage={doc.errorMessage}
                    />
                  </div>

                  <h2 className="font-headline text-xl font-semibold text-on-surface">
                    {doc.title}
                  </h2>

                  {doc.status === 'FAILED' || doc.status === 'Failed' ? (
                    <div className="p-4 rounded bg-error-container border border-outline-variant flex flex-col gap-3">
                      <div className="flex items-start gap-2 text-xs text-on-error-container">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{doc.errorMessage || 'Processing failed. Click Retry to try again.'}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void retryFailedDocument(doc.id)}
                          className="inline-flex items-center gap-1.5 h-8 px-3 rounded bg-surface border border-outline-variant text-xs font-medium text-on-surface hover:bg-moss-tint"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Retry indexing</span>
                        </button>
                      </div>
                    </div>
                  ) : doc.status === 'QUEUED' ||
                    doc.status === 'EXTRACTING' ||
                    doc.status === 'EMBEDDING' ? (
                    <p className="text-sm text-on-surface-variant">
                      Indexing is currently in progress ({doc.status}). Status refreshes automatically.
                    </p>
                  ) : (
                    <p className="text-sm text-on-surface-variant">
                      Document indexed{doc.pageCount > 0 ? ` (${doc.pageCount} pages)` : ''}. Interactive page preview and citations will be wired in M7.
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={handleDownload}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded border border-outline-variant bg-surface text-xs font-medium text-on-surface hover:bg-moss-tint"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download original file</span>
                    </button>
                    <Link
                      href="/documents"
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      Return to Document Library
                    </Link>
                  </div>
                </article>
              ) : (
              <article
                style={{
                  fontSize: `${zoomPercent}%`,
                }}
                className={`bg-surface-container border border-outline-variant rounded-md p-6 sm:p-8 lg:p-10 ${
                  fitWidth ? 'max-w-4xl' : 'max-w-2xl'
                } w-full flex flex-col gap-5 self-start transition-all`}
              >
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-outline-variant">
                  <span className="font-mono text-[11px] text-on-surface-variant uppercase truncate">
                    {doc.headerSubtitle}
                  </span>
                  <span className="font-mono text-[11px] text-on-surface-variant tabular-nums shrink-0">
                    Page {pageData.pageNumber}
                  </span>
                </div>

                {highlightPulsePage === pageData.pageNumber && selectedCitation && (
                  <div className="p-3 rounded bg-accent-tint border border-aged-brass flex items-start justify-between gap-3">
                    <div className="flex flex-col gap-1">
                      <span className="font-mono text-[11px] font-medium text-on-surface">
                        Active citation · [{selectedCitation.sourceLabel}] · Page{' '}
                        {selectedCitation.pageNumber}
                      </span>
                      <p className="text-xs text-on-surface-variant italic">
                        “{selectedCitation.quote}”
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setHighlightPulsePage(null)}
                      className="text-[11px] text-on-surface-variant hover:text-on-surface shrink-0"
                    >
                      Clear
                    </button>
                  </div>
                )}

                <h2 className="font-headline text-xl font-semibold text-on-surface">
                  {pageData.sectionTitle}
                </h2>

                {pageData.paragraphs.map((para, idx) => (
                  <p
                    key={idx}
                    className="font-body text-[15px] leading-relaxed text-on-surface text-pretty"
                  >
                    {para}
                  </p>
                ))}

                {pageData.highlightedCitation && (
                  <div
                    id="cited-passage"
                    className="p-4 rounded bg-accent-tint border border-aged-brass flex flex-col gap-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-on-surface font-medium">
                        {pageData.highlightedCitation.label}
                      </span>
                      <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                        Page {pageData.pageNumber}
                      </span>
                    </div>
                    <p className="font-body text-[15px] leading-relaxed text-on-surface text-pretty">
                      {pageData.highlightedCitation.text}
                    </p>
                  </div>
                )}

                {pageData.subSectionTitle && (
                  <h3 className="font-headline text-base font-semibold text-on-surface pt-1">
                    {pageData.subSectionTitle}
                  </h3>
                )}

                {pageData.subParagraphs?.map((subPara, idx) => (
                  <p
                    key={idx}
                    className="font-body text-[15px] leading-relaxed text-on-surface text-pretty"
                  >
                    {subPara}
                  </p>
                ))}

                {pageData.table && (
                  <div className="border border-outline-variant rounded overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-surface-container-high border-b border-outline-variant">
                          {pageData.table.headers.map((header, idx) => (
                            <th
                              key={header}
                              className={`px-3 py-2 text-[11px] font-medium text-on-surface-variant uppercase ${
                                idx > 0 ? 'text-right' : ''
                              }`}
                            >
                              {header}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant">
                        {pageData.table.rows.map((row, rIdx) => (
                          <tr key={rIdx}>
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className={`px-3 py-2 text-[13px] text-on-surface ${
                                  cIdx > 0
                                    ? 'font-mono text-xs text-right tabular-nums'
                                    : ''
                                }`}
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </article>
              )}
            </div>
          </div>
        </section>

        {/* Mobile History Panel */}
        {mobilePanel === 'history' && (
          <section className="lg:hidden flex-1 p-4 bg-surface-container flex flex-col gap-3">
            <h2 className="font-headline text-base font-semibold text-on-surface">
              Recent chats on this document
            </h2>
            {docChats.length === 0 ? (
              <p className="text-xs text-on-surface-variant">
                No previous conversations yet.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {docChats.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setActiveChatId(c.id);
                      setMobilePanel('chat');
                    }}
                    className="p-3 rounded border border-outline-variant bg-surface text-left hover:bg-moss-tint"
                  >
                    <p className="text-sm font-medium text-on-surface">{c.title}</p>
                    <span className="font-mono text-[11px] text-on-surface-variant">
                      {c.messages.length} messages · {c.timeLabel}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* RIGHT AREA: Integrated AI Assistant Panel */}
        <aside
          aria-label="AI assistant"
          className={`${
            mobilePanel === 'chat' ? 'flex' : 'hidden lg:flex'
          } w-full lg:w-[400px] shrink-0 bg-surface-container border-l border-outline-variant flex-col justify-between`}
        >
          <div className="flex flex-col flex-1 min-h-0">
            {/* Assistant Header */}
            <div className="px-4 py-3 border-b border-outline-variant flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="font-headline text-sm font-semibold text-on-surface whitespace-nowrap">
                  AI assistant
                </h2>
                <select
                  aria-label="AI model"
                  value={selectedModel}
                  onChange={(e) =>
                    setSelectedModel(
                      e.target.value as 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite'
                    )
                  }
                  className="h-7 pl-2 pr-6 rounded bg-surface border border-outline-variant font-mono text-[11px] text-on-surface focus:outline-none focus:border-secondary"
                >
                  <option value="gemini-4-hydrogen">Gemini 4 Hydrogen</option>
                  <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite</option>
                </select>
              </div>
              <button
                type="button"
                onClick={handleNewChat}
                className="h-7 px-2.5 rounded border border-outline-variant bg-surface text-on-surface text-xs font-medium hover:bg-moss-tint whitespace-nowrap shrink-0"
              >
                New chat
              </button>
            </div>

            {/* Chat Messages Body */}
            <div className="p-4 flex flex-col gap-4 flex-1 overflow-y-auto">
              <AiUnavailable />

              {/* Selected Source Reference Card */}
              {selectedCitation && (
                <div className="p-3 rounded bg-accent-tint border border-aged-brass flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-on-surface truncate">
                      {selectedCitation.documentTitle}
                    </span>
                    <span className="font-mono text-[11px] text-on-surface shrink-0 tabular-nums">
                      [{selectedCitation.sourceLabel}] · Page {selectedCitation.pageNumber}
                    </span>
                  </div>
                  <p className="text-xs text-on-surface-variant text-pretty">
                    “{selectedCitation.quote}”
                  </p>
                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={() => handleCitationClick(selectedCitation)}
                      className="text-[11px] font-medium text-primary hover:underline"
                    >
                      Jump to page {selectedCitation.pageNumber}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        addBookmark({
                          documentId: doc.id,
                          documentTitle: doc.title,
                          pageNumber: selectedCitation.pageNumber,
                          excerpt: selectedCitation.quote,
                        })
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-on-surface hover:text-primary"
                    >
                      <Bookmark className="w-3 h-3" />
                      <span>Save citation</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Suggested Questions + Composer */}
          <div className="border-t border-outline-variant flex flex-col">
            <div className="px-4 py-2.5 bg-surface-container-high border-b border-outline-variant flex flex-wrap gap-1.5">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={isGenerating}
                  onClick={() => submitQuestion(q)}
                  className="px-2.5 py-1 rounded-sm bg-surface-container border border-outline-variant text-[11px] font-medium text-on-surface hover:bg-moss-tint text-left disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitQuestion(inputText);
              }}
              className="p-3 flex flex-col gap-2 bg-surface-container"
            >
              <label className="sr-only" htmlFor="doc-chat-input">
                Ask a question about this document
              </label>
              <textarea
                id="doc-chat-input"
                rows={2}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    submitQuestion(inputText);
                  }
                }}
                placeholder="Ask a question about this document..."
                className="w-full px-3 py-2 rounded bg-surface border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:bg-surface-container focus:border-secondary resize-none"
              />
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setScopeMode((prev) => (prev === 'full' ? 'page' : 'full'))
                  }
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-on-surface-variant hover:bg-moss-tint text-xs font-medium"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>
                    {scopeMode === 'full' ? 'Full document' : `Page ${currentPage} only`}
                  </span>
                </button>
                <div className="flex items-center gap-2">
                  <Link
                    href={`/ai-tools/summarizer?docId=${doc.id}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-outline-variant bg-surface text-xs font-medium text-on-surface hover:bg-moss-tint"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-primary" />
                    <span className="hidden sm:inline">Summarize</span>
                  </Link>
                  <button
                    type="submit"
                    disabled={!inputText.trim() || isGenerating}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-hover disabled:opacity-50"
                  >
                    <span>Send</span>
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </form>
          </div>
        </aside>
      </div>
    </AppShell>
  );
}

export default function DocumentReaderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-surface flex items-center justify-center text-sm text-on-surface-variant">
          Loading document reader...
        </div>
      }
    >
      <DocumentReaderInner id={id} />
    </Suspense>
  );
}
