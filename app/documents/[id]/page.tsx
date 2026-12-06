'use client';

import React, { Suspense, use, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowUp,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileText,
  Loader2,
  Maximize2,
  MessageSquare,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { ChatMessageBody } from '@/components/ChatMessageBody';
import { PdfCanvasViewer } from '@/components/PdfCanvasViewer';
import { useKnowSpace } from '@/components/KnowSpaceProvider';
import { DocumentStatusBadge } from '@/components/WorkspaceIcon';
import {
  AnswerLength,
  AnswerStyle,
  sendMessageFeedback,
  SseSourceItem,
  streamChatMessage,
} from '@/lib/api/chat';
import { ApiDocumentChunk, listDocumentChunks } from '@/lib/api/documents';
import { ChatMessage, CitationRef } from '@/lib/types';

interface ViewerPage {
  pageNumber: number;
  sectionTitle: string;
  chunks: ApiDocumentChunk[];
}

const CHUNKS_PER_TEXT_PAGE = 5;

function buildViewerPages(chunks: ApiDocumentChunk[]): {
  pages: ViewerPage[];
  chunkPageMap: Map<string, number>;
} {
  const chunkPageMap = new Map<string, number>();
  if (chunks.length === 0) {
    return { pages: [], chunkPageMap };
  }

  const hasPdfPages = chunks.some((c) => typeof c.pageNumber === 'number' && c.pageNumber > 0);
  if (hasPdfPages) {
    const byPage = new Map<number, ApiDocumentChunk[]>();
    for (const c of chunks) {
      const p = c.pageNumber && c.pageNumber > 0 ? c.pageNumber : 1;
      const list = byPage.get(p) ?? [];
      list.push(c);
      byPage.set(p, list);
      chunkPageMap.set(c.id, p);
    }
    const pages = [...byPage.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([pageNumber, pageChunks]) => ({
        pageNumber,
        sectionTitle: pageChunks[0]?.locator || `Page ${pageNumber}`,
        chunks: pageChunks,
      }));
    return { pages, chunkPageMap };
  }

  const pages: ViewerPage[] = [];
  for (let i = 0; i < chunks.length; i += CHUNKS_PER_TEXT_PAGE) {
    const slice = chunks.slice(i, i + CHUNKS_PER_TEXT_PAGE);
    const pageNumber = pages.length + 1;
    for (const c of slice) {
      chunkPageMap.set(c.id, pageNumber);
    }
    pages.push({
      pageNumber,
      sectionTitle: slice[0]?.locator || `Section ${pageNumber}`,
      chunks: slice,
    });
  }
  return { pages, chunkPageMap };
}

const SUGGESTED_QUESTIONS = [
  'Summarise the key findings.',
  'What are the main recommendations?',
  'Explain the methodology.',
  'Find important statistics.',
];

function DocumentReaderInner({ id }: { id: string }) {
  const searchParams = useSearchParams();
  const initialChatId = searchParams.get('chatId');
  const initialChunkId = searchParams.get('chunk');
  const initialPageParam = Number(searchParams.get('page') || '0');

  const {
    documents,
    workspaces,
    chats,
    createChatThread,
    renameChatThread,
    deleteChatThread,
    loadChatMessages,
    setChatThreadMessages,
    refreshChats,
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
    () => chats.filter((c) => c.workspaceId === doc?.workspaceId),
    [chats, doc?.workspaceId]
  );

  const [chunkData, setChunkData] = useState<{
    docId: string;
    chunks: ApiDocumentChunk[];
    error?: string;
  } | null>(null);
  const [pdfViewMode, setPdfViewMode] = useState<'pdf' | 'text'>('pdf');
  const [pdfRetryKey, setPdfRetryKey] = useState(0);
  const [pdfBytesState, setPdfBytesState] = useState<{
    docId: string;
    retryKey: number;
    bytes: ArrayBuffer | null;
    error: string | null;
  } | null>(null);
  const [pdfPageCountState, setPdfPageCountState] = useState<{
    docId: string;
    count: number;
  } | null>(null);
  const [highlightedChunkOverride, setHighlightedChunkOverride] = useState<{
    docId: string;
    chunkId: string | null;
  } | null>(null);

  const isDocReady = doc?.status === 'READY' || doc?.status === 'Indexed';

  useEffect(() => {
    if (!doc?.id || doc.fileType !== 'PDF' || !isDocReady || pdfViewMode !== 'pdf') return;
    let cancelled = false;
    const controller = new AbortController();
    const targetDocId = doc.id;
    const targetRetryKey = pdfRetryKey;

    const loadPdfBytes = async () => {
      const maxAttempts = 6;
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        if (cancelled) return;
        try {
          const res = await fetch(
            `/api/documents/${encodeURIComponent(targetDocId)}/file`,
            {
              credentials: 'include',
              headers: { Accept: 'application/pdf' },
              signal: controller.signal,
            }
          );

          const contentType = (res.headers.get('content-type') || '').toLowerCase();
          if (res.ok && contentType.includes('application/pdf')) {
            const bytes = await res.arrayBuffer();
            if (cancelled) return;
            setPdfBytesState({
              docId: targetDocId,
              retryKey: targetRetryKey,
              bytes,
              error: null,
            });
            return;
          }

          const shouldRetry =
            res.status === 502 ||
            res.status === 503 ||
            res.status === 504 ||
            (res.ok && !contentType.includes('application/pdf'));
          if (!shouldRetry || attempt === maxAttempts) {
            if (!cancelled) {
              setPdfBytesState({
                docId: targetDocId,
                retryKey: targetRetryKey,
                bytes: null,
                error:
                  res.status === 404
                    ? 'PDF file could not be found on storage.'
                    : 'Backend is still waking up or returned a non-PDF response.',
              });
            }
            return;
          }
        } catch (err) {
          if (cancelled) return;
          if (attempt === maxAttempts) {
            setPdfBytesState({
              docId: targetDocId,
              retryKey: targetRetryKey,
              bytes: null,
              error: err instanceof Error ? err.message : 'Unable to load PDF preview.',
            });
            return;
          }
        }

        await new Promise((resolve) => setTimeout(resolve, attempt * 2500));
      }
    };

    void loadPdfBytes();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [doc?.id, doc?.fileType, isDocReady, pdfViewMode, pdfRetryKey]);

  const activePdfState =
    pdfBytesState &&
    pdfBytesState.docId === doc?.id &&
    pdfBytesState.retryKey === pdfRetryKey
      ? pdfBytesState
      : null;
  const activePdfBytes = activePdfState?.bytes ?? null;
  const activePdfError = activePdfState?.error ?? null;
  const isPdfLoading = Boolean(
    doc?.id &&
      doc.fileType === 'PDF' &&
      isDocReady &&
      pdfViewMode === 'pdf' &&
      !activePdfState
  );

  useEffect(() => {
    if (!doc?.id || !isDocReady) return;
    if (chunkData?.docId === doc.id && !chunkData.error) return;
    let cancelled = false;
    listDocumentChunks(doc.id)
      .then((res) => {
        if (!cancelled) {
          setChunkData({ docId: doc.id, chunks: res.chunks });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setChunkData({
            docId: doc.id,
            chunks: [],
            error: err instanceof Error ? err.message : 'Unable to load document chunks.',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [doc?.id, isDocReady, chunkData?.docId, chunkData?.error]);

  const docChunks = useMemo(
    () => (chunkData && chunkData.docId === doc?.id ? chunkData.chunks : []),
    [chunkData, doc?.id]
  );
  const isChunksLoading = Boolean(doc?.id && isDocReady && chunkData?.docId !== doc.id);

  const { pages: viewerPages, chunkPageMap } = useMemo(
    () => buildViewerPages(docChunks),
    [docChunks]
  );

  const activeHighlightedChunkId =
    highlightedChunkOverride && highlightedChunkOverride.docId === doc?.id
      ? highlightedChunkOverride.chunkId
      : initialChunkId;

  const activeHighlightedChunk = useMemo(
    () =>
      activeHighlightedChunkId
        ? docChunks.find((c) => c.id === activeHighlightedChunkId) || null
        : null,
    [docChunks, activeHighlightedChunkId]
  );

  const defaultPage = useMemo(() => {
    if (!doc) return 1;
    if (initialChunkId && chunkPageMap.has(initialChunkId)) {
      return chunkPageMap.get(initialChunkId)!;
    }
    const maxPages = viewerPages.length || doc.pages.length || doc.pageCount || 1;
    if (initialPageParam >= 1 && initialPageParam <= maxPages) {
      return initialPageParam;
    }
    return doc.pages.find((p) => p.highlightedCitation)?.pageNumber || 1;
  }, [doc, initialChunkId, chunkPageMap, viewerPages.length, initialPageParam]);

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

  const [answerStyle, setAnswerStyle] = useState<AnswerStyle>('Simple');
  const [answerLength, setAnswerLength] = useState<AnswerLength>('Medium');
  const [scopeMode, setScopeMode] = useState<'doc' | 'workspace'>('doc');
  const [inputText, setInputText] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [messagesError, setMessagesError] = useState<{
    chatId: string;
    message: string;
  } | null>(null);
  const [streamingContent, setStreamingContent] = useState('');
  const [streamingSources, setStreamingSources] = useState<SseSourceItem[]>([]);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [isRenamingChat, setIsRenamingChat] = useState(false);
  const [renameChatInput, setRenameChatInput] = useState('');
  const [errorState, setErrorState] = useState<{ message: string; lastQuestion: string } | null>(
    null
  );
  const abortControllerRef = useRef<AbortController | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);
  const [citationOverride, setCitationOverride] = useState<{
    threadId: string | null;
    citation: CitationRef | null;
  } | null>(null);
  const [highlightPulsePage, setHighlightPulsePage] = useState<number | null>(null);

  const activeThread = useMemo(
    () => chats.find((c) => c.id === activeChatId) || null,
    [chats, activeChatId]
  );

  const activeMessagesError =
    messagesError && messagesError.chatId === activeChatId
      ? messagesError.message
      : null;
  const isMessagesLoading = Boolean(
    activeChatId && activeThread && !activeThread.loaded && !activeMessagesError
  );

  useEffect(() => {
    if (!activeChatId) return;
    if (activeThread?.loaded) return;
    let cancelled = false;
    loadChatMessages(activeChatId).catch((err) => {
      if (!cancelled) {
        setMessagesError({
          chatId: activeChatId,
          message: err instanceof Error ? err.message : 'Unable to load messages.',
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeChatId, activeThread?.loaded, loadChatMessages]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeThread?.messages.length, streamingContent]);

  const selectedCitation =
    citationOverride && citationOverride.threadId === activeChatId
      ? citationOverride.citation
      : null;
  const setSelectedCitation = (citation: CitationRef | null) =>
    setCitationOverride({ threadId: activeChatId, citation });

  useEffect(() => {
    if (!activeHighlightedChunkId) return;
    const el = document.getElementById('cited-chunk');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeHighlightedChunkId, currentPage, pdfViewMode]);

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

  const detectedPdfPages =
    pdfPageCountState && pdfPageCountState.docId === doc.id ? pdfPageCountState.count : 0;
  const totalPages = Math.max(
    1,
    detectedPdfPages || viewerPages.length || doc.pages.length || doc.pageCount || 1
  );
  const currentViewerPage =
    viewerPages.find((p) => p.pageNumber === currentPage) || viewerPages[0] || null;
  const pageData = doc.pages.find((p) => p.pageNumber === currentPage) || doc.pages[0];

  const handleCitationClick = (cit: CitationRef) => {
    setSelectedCitation(cit);
    if (cit.documentId === doc.id) {
      const mappedPage = cit.chunkId ? chunkPageMap.get(cit.chunkId) : undefined;
      const targetPage = Math.min(Math.max(1, mappedPage ?? cit.pageNumber), totalPages);
      setCurrentPage(targetPage);
      setHighlightPulsePage(targetPage);
      setHighlightedChunkOverride({ docId: doc.id, chunkId: cit.chunkId || null });
      setMobilePanel('doc');
    }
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

  const handleNewChat = async () => {
    if (!doc) return;
    try {
      const created = await createChatThread(doc.workspaceId);
      setActiveChatId(created.id);
      setIsRenamingChat(false);
      setErrorState(null);
      setSelectedCitation(null);
      setStreamingContent('');
      setStreamingSources([]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to create chat.', 'error');
    }
  };

  const handleRenameActiveChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !renameChatInput.trim()) return;
    try {
      await renameChatThread(activeThread.id, renameChatInput.trim());
      setIsRenamingChat(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to rename chat.', 'error');
    }
  };

  const handleDeleteActiveChat = async () => {
    if (!activeThread) return;
    try {
      const deletingId = activeThread.id;
      await deleteChatThread(deletingId);
      const remaining = docChats.filter((c) => c.id !== deletingId);
      setActiveChatId(remaining[0]?.id || null);
      setSelectedCitation(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete chat.', 'error');
    }
  };

  const handleStopGeneration = () => {
    abortControllerRef.current?.abort();
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedMsgId(msg.id);
      showToast('Copied answer to clipboard');
      window.setTimeout(() => {
        setCopiedMsgId((curr) => (curr === msg.id ? null : curr));
      }, 1800);
    } catch {
      showToast('Unable to copy text', 'error');
    }
  };

  const handleFeedback = async (msg: ChatMessage, value: 1 | -1) => {
    if (!activeThread) return;
    const prevFeedback = msg.feedback ?? null;
    setChatThreadMessages(activeThread.id, (prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, feedback: value } : m))
    );
    try {
      await sendMessageFeedback(msg.id, value);
    } catch (err) {
      setChatThreadMessages(activeThread.id, (prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, feedback: prevFeedback } : m))
      );
      showToast(err instanceof Error ? err.message : 'Unable to save feedback.', 'error');
    }
  };

  const submitQuestion = async (
    questionText: string,
    opts?: { regenerate?: boolean }
  ) => {
    if (!doc || isGenerating) return;
    const isRegenerate = Boolean(opts?.regenerate);
    const trimmed = questionText.trim();
    if (!isRegenerate && !trimmed) return;

    setErrorState(null);
    if (!isRegenerate) {
      setInputText('');
    }
    setIsGenerating(true);
    setStreamingContent('');
    setStreamingSources([]);

    let targetChatId = activeChatId;
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const wasEmpty = !activeThread || activeThread.messages.length === 0;
      if (!targetChatId) {
        const created = await createChatThread(doc.workspaceId);
        targetChatId = created.id;
        setActiveChatId(created.id);
      }

      if (!isRegenerate) {
        const optimisticUserMsg: ChatMessage = {
          id: `temp-user-${Date.now()}`,
          role: 'user',
          timestamp: 'Just now',
          content: trimmed,
          status: 'COMPLETE',
        };
        setChatThreadMessages(
          targetChatId,
          (prev) => [...prev, optimisticUserMsg],
          wasEmpty && activeThread?.title === 'New chat'
            ? trimmed.slice(0, 60)
            : undefined
        );
      }

      let streamError: string | null = null;
      await streamChatMessage({
        chatId: targetChatId,
        ...(isRegenerate ? { regenerate: true } : { content: trimmed }),
        style: answerStyle,
        length: answerLength,
        documentIds: scopeMode === 'doc' ? [doc.id] : undefined,
        signal: controller.signal,
        onSources: (sources) => {
          setStreamingSources(sources);
        },
        onToken: (delta) => {
          setStreamingContent((prev) => prev + delta);
        },
        onError: (errPayload) => {
          streamError = errPayload.message || 'The AI service is busy. Please try again.';
        },
      });

      if (streamError) {
        setErrorState({
          message: streamError,
          lastQuestion: trimmed,
        });
      } else {
        if (!isRegenerate) {
          recordQuestionAsked(doc.title, doc.id);
        }
        await loadChatMessages(targetChatId);
        if (wasEmpty) {
          void refreshChats();
        }
      }
    } catch (err) {
      const isAbort =
        controller.signal.aborted ||
        (err instanceof Error && err.name === 'AbortError');
      if (isAbort && targetChatId) {
        await new Promise((r) => setTimeout(r, 350));
        const loaded = await loadChatMessages(targetChatId).catch(() => []);
        if (loaded.length > 0 && loaded[loaded.length - 1].role === 'user') {
          await new Promise((r) => setTimeout(r, 450));
          await loadChatMessages(targetChatId).catch(() => undefined);
        }
      } else {
        const msg =
          err instanceof Error ? err.message : 'Failed to stream answer. Please try again.';
        setErrorState({
          message: msg,
          lastQuestion: trimmed,
        });
        if (targetChatId) {
          await loadChatMessages(targetChatId).catch(() => undefined);
        }
      }
    } finally {
      abortControllerRef.current = null;
      setIsGenerating(false);
      setStreamingContent('');
    }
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

      <div className="flex-1 min-w-0 min-h-0 flex flex-col lg:flex-row lg:overflow-hidden">
        {/* CENTER AREA: Document Reader */}
        <section
          className={`${
            mobilePanel === 'doc' ? 'flex' : 'hidden lg:flex'
          } flex-1 min-w-0 min-h-0 flex-col bg-surface lg:overflow-hidden`}
        >
          {/* Reader Toolbar */}
          <div className="shrink-0 bg-surface-container border-b border-outline-variant px-4 py-2 flex flex-wrap items-center justify-between gap-2">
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
              {doc.fileType === 'PDF' && isDocReady && (
                <div className="flex items-center border border-outline-variant rounded bg-surface p-0.5">
                  <button
                    type="button"
                    onClick={() => setPdfViewMode('pdf')}
                    className={`px-2 py-0.5 rounded-sm text-[11px] font-medium ${
                      pdfViewMode === 'pdf'
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setPdfViewMode('text')}
                    className={`px-2 py-0.5 rounded-sm text-[11px] font-medium ${
                      pdfViewMode === 'text'
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      <FileText className="w-3 h-3" />
                      Text
                    </span>
                  </button>
                </div>
              )}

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
          <div className="flex-1 min-w-0 min-h-0 flex lg:overflow-hidden">
            {/* Page / Section Navigation Rail */}
            <aside
              aria-label="Document pages and sections"
              className="hidden xl:flex w-48 shrink-0 border-r border-outline-variant bg-surface-container-low p-3 flex-col gap-3 overflow-y-auto"
            >
              {doc.fileType === 'PDF' ? (
                <div className="flex flex-col gap-2">
                  <span className="text-[11px] font-medium text-on-surface-variant uppercase px-1">
                    Pages ({totalPages})
                  </span>
                  <div className="grid grid-cols-2 gap-2 px-1">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNo) => (
                      <button
                        key={pageNo}
                        type="button"
                        onClick={() => setCurrentPage(pageNo)}
                        className={`h-11 rounded-sm bg-surface-container flex items-center justify-center font-mono text-[11px] transition-colors ${
                          pageNo === currentPage
                            ? 'border-2 border-primary text-on-surface font-medium'
                            : 'border border-outline-variant text-on-surface-variant hover:border-secondary'
                        }`}
                      >
                        p. {pageNo}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium text-on-surface-variant uppercase px-2">
                    Sections
                  </span>
                  {(viewerPages.length > 0 ? viewerPages : doc.pages).map((p) => (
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
              )}
            </aside>

            {/* Page Canvas */}
            <div className="flex-1 min-w-0 min-h-0 p-4 sm:p-6 lg:p-8 flex justify-center overflow-y-auto">
              {doc.fileType === 'PDF' && isDocReady && pdfViewMode === 'pdf' ? (
                <div className="w-full max-w-4xl flex flex-col gap-3 self-start">
                  {activeHighlightedChunk && (
                    <div
                      id="cited-chunk"
                      className="p-3.5 rounded-md bg-accent-tint border border-aged-brass flex flex-col gap-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-on-surface">
                          Cited passage · {activeHighlightedChunk.locator}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPdfViewMode('text')}
                            className="text-[11px] font-medium text-primary hover:underline"
                          >
                            View in text
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setHighlightedChunkOverride({ docId: doc.id, chunkId: null })
                            }
                            aria-label="Clear highlight"
                            className="text-on-surface-variant hover:text-on-surface"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs leading-relaxed text-on-surface text-pretty">
                        {activeHighlightedChunk.content}
                      </p>
                    </div>
                  )}
                  {isPdfLoading ? (
                    <div className="w-full h-[calc(100vh-12rem)] min-h-[420px] rounded-md border border-outline-variant bg-surface-container flex flex-col items-center justify-center gap-3 p-6 text-center">
                      <Loader2 className="w-5 h-5 animate-spin text-primary" />
                      <div className="flex flex-col gap-1">
                        <p className="text-sm font-medium text-on-surface">
                          Loading PDF preview...
                        </p>
                        <p className="text-xs text-on-surface-variant">
                          Free backend instances may take up to 30 seconds to wake up on the first request.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPdfViewMode('text')}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        View extracted text instead
                      </button>
                    </div>
                  ) : activePdfError || !activePdfBytes ? (
                    <div className="w-full min-h-[320px] rounded-md border border-outline-variant bg-surface-container flex flex-col items-center justify-center gap-3 p-6 text-center">
                      <AlertCircle className="w-5 h-5 text-error" />
                      <div className="flex flex-col gap-1 max-w-md">
                        <p className="text-sm font-medium text-on-surface">
                          Could not load PDF preview
                        </p>
                        <p className="text-xs text-on-surface-variant">
                          {activePdfError || 'The PDF stream was interrupted.'}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setPdfRetryKey((k) => k + 1)}
                          className="h-8 px-3 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-hover"
                        >
                          Retry PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => setPdfViewMode('text')}
                          className="h-8 px-3 rounded border border-outline-variant bg-surface text-xs text-on-surface hover:bg-moss-tint"
                        >
                          Switch to Text view
                        </button>
                      </div>
                    </div>
                  ) : (
                    <PdfCanvasViewer
                      pdfBytes={activePdfBytes}
                      currentPage={currentPage}
                      zoomPercent={zoomPercent}
                      fitWidth={fitWidth}
                      onNumPages={(count) =>
                        setPdfPageCountState({ docId: doc.id, count })
                      }
                      onRenderError={(errMsg) =>
                        setPdfBytesState({
                          docId: doc.id,
                          retryKey: pdfRetryKey,
                          bytes: null,
                          error: errMsg,
                        })
                      }
                    />
                  )}
                </div>
              ) : isChunksLoading ? (
                <div className="bg-surface-container border border-outline-variant rounded-md p-8 max-w-2xl w-full flex items-center justify-center gap-2 text-xs text-on-surface-variant self-start">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading document passages...</span>
                </div>
              ) : currentViewerPage ? (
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
                      Page {currentViewerPage.pageNumber} of {totalPages}
                    </span>
                  </div>

                  <h2 className="font-headline text-xl font-semibold text-on-surface">
                    {currentViewerPage.sectionTitle}
                  </h2>

                  <div className="flex flex-col gap-4">
                    {currentViewerPage.chunks.map((chunk) => {
                      const isHighlighted = chunk.id === activeHighlightedChunkId;
                      return (
                        <div
                          key={chunk.id}
                          id={isHighlighted ? 'cited-chunk' : undefined}
                          className={
                            isHighlighted
                              ? 'p-4 rounded bg-accent-tint border border-aged-brass flex flex-col gap-1.5'
                              : 'flex flex-col gap-1'
                          }
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] text-on-surface-variant">
                              {chunk.locator}
                            </span>
                            {isHighlighted && (
                              <span className="font-mono text-[10px] font-semibold text-on-surface uppercase">
                                Cited passage
                              </span>
                            )}
                          </div>
                          <p className="font-body text-[15px] leading-relaxed text-on-surface whitespace-pre-wrap text-pretty">
                            {chunk.content}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </article>
              ) : !pageData ? (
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
          } w-full lg:w-[400px] shrink-0 bg-surface-container border-l border-outline-variant flex-col justify-between lg:h-full lg:min-h-0 lg:overflow-hidden`}
        >
          <div className="flex flex-col flex-1 min-h-0">
            {/* Assistant Header */}
            <div className="shrink-0 px-4 py-2.5 border-b border-outline-variant flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <h2 className="font-headline text-sm font-semibold text-on-surface whitespace-nowrap">
                    AI assistant
                  </h2>
                  {docChats.length > 0 && !isRenamingChat && (
                    <select
                      aria-label="Active conversation"
                      value={activeChatId || ''}
                      onChange={(e) => {
                        setActiveChatId(e.target.value || null);
                        setErrorState(null);
                        setSelectedCitation(null);
                      }}
                      className="h-7 max-w-[170px] px-2 rounded bg-surface border border-outline-variant text-[11px] text-on-surface truncate focus:outline-none focus:border-secondary"
                    >
                      {docChats.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {activeThread && !isRenamingChat && (
                    <>
                      <button
                        type="button"
                        aria-label="Rename chat"
                        title="Rename chat"
                        onClick={() => {
                          setRenameChatInput(activeThread.title);
                          setIsRenamingChat(true);
                        }}
                        className="w-7 h-7 rounded border border-outline-variant bg-surface text-on-surface-variant hover:text-on-surface hover:bg-moss-tint flex items-center justify-center"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        aria-label="Delete chat"
                        title="Delete chat"
                        onClick={() => void handleDeleteActiveChat()}
                        className="w-7 h-7 rounded border border-outline-variant bg-surface text-on-surface-variant hover:text-error hover:bg-error-container flex items-center justify-center"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => void handleNewChat()}
                    className="h-7 px-2.5 rounded border border-outline-variant bg-surface text-on-surface text-xs font-medium hover:bg-moss-tint whitespace-nowrap disabled:opacity-50"
                  >
                    New chat
                  </button>
                </div>
              </div>

              {isRenamingChat && activeThread && (
                <form onSubmit={handleRenameActiveChat} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={renameChatInput}
                    onChange={(e) => setRenameChatInput(e.target.value)}
                    className="h-7 px-2 rounded bg-surface border border-secondary text-xs text-on-surface flex-1 min-w-0"
                  />
                  <button
                    type="submit"
                    className="h-7 px-2.5 rounded bg-primary text-on-primary text-[11px] font-medium"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsRenamingChat(false)}
                    className="h-7 px-2 rounded border border-outline-variant text-[11px] text-on-surface-variant"
                  >
                    Cancel
                  </button>
                </form>
              )}

              {/* Style & Length Selectors */}
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1 text-[11px] text-on-surface-variant">
                  <span>Style</span>
                  <select
                    aria-label="Answer style"
                    value={answerStyle}
                    onChange={(e) => setAnswerStyle(e.target.value as AnswerStyle)}
                    className="h-6 px-1.5 rounded bg-surface border border-outline-variant text-[11px] text-on-surface"
                  >
                    <option value="Simple">Simple</option>
                    <option value="Bullets">Bullets</option>
                    <option value="Exam-ready">Exam-ready</option>
                  </select>
                </label>
                <label className="flex items-center gap-1 text-[11px] text-on-surface-variant">
                  <span>Length</span>
                  <select
                    aria-label="Answer length"
                    value={answerLength}
                    onChange={(e) => setAnswerLength(e.target.value as AnswerLength)}
                    className="h-6 px-1.5 rounded bg-surface border border-outline-variant text-[11px] text-on-surface"
                  >
                    <option value="Short">Short</option>
                    <option value="Medium">Medium</option>
                    <option value="Detailed">Detailed</option>
                  </select>
                </label>
              </div>
            </div>

            {/* Chat Messages Body */}
            <div className="p-4 flex flex-col gap-3 flex-1 min-h-0 overflow-y-auto">
              {isMessagesLoading ? (
                <div className="flex items-center gap-2 text-xs text-on-surface-variant py-6 justify-center">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading conversation...</span>
                </div>
              ) : activeMessagesError ? (
                <div className="p-3 rounded bg-error-container text-xs text-on-error-container">
                  {activeMessagesError}
                </div>
              ) : !activeThread || (activeThread.messages.length === 0 && !isGenerating) ? (
                <div className="p-4 rounded bg-surface border border-outline-variant flex flex-col gap-1.5">
                  <p className="text-xs font-medium text-on-surface">
                    Ask a question about {scopeMode === 'doc' ? doc.title : 'this workspace'}
                  </p>
                  <p className="text-[11px] text-on-surface-variant">
                    Answers are grounded in your indexed documents with clickable numbered citations.
                  </p>
                </div>
              ) : null}

              {(() => {
                const msgs = activeThread?.messages ?? [];
                const lastAssistantIdx = msgs.reduce(
                  (acc, m, i) => (m.role === 'assistant' ? i : acc),
                  -1
                );
                return msgs.map((msg, idx) => {
                  const isLastAssistant = idx === lastAssistantIdx;

                  if (msg.role === 'user') {
                    return (
                      <div key={msg.id} className="self-end max-w-[88%] flex flex-col items-end gap-1">
                        <div className="px-3 py-2 rounded-md bg-moss-selected border border-outline-variant text-[13px] text-on-surface">
                          {msg.content}
                        </div>
                        {!isGenerating && idx === msgs.length - 1 && (
                          <button
                            type="button"
                            onClick={() => void submitQuestion('', { regenerate: true })}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-on-surface-variant hover:text-on-surface hover:bg-moss-tint"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Regenerate</span>
                          </button>
                        )}
                      </div>
                    );
                  }

                  if (msg.status === 'ERROR') {
                    return (
                      <div
                        key={msg.id}
                        className="p-3 rounded bg-error-container text-xs text-on-error-container flex items-center justify-between gap-2"
                      >
                        <span>The AI service was unavailable for this turn.</span>
                        {isLastAssistant && (
                          <button
                            type="button"
                            disabled={isGenerating}
                            onClick={() => void submitQuestion('', { regenerate: true })}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-surface border border-outline-variant text-[11px] font-medium text-on-surface shrink-0 disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Regenerate</span>
                          </button>
                        )}
                      </div>
                    );
                  }

                  if (msg.isNotFound) {
                    return (
                      <div
                        key={msg.id}
                        className="p-3 rounded bg-surface border border-outline-variant text-xs text-on-surface-variant flex flex-col gap-2"
                      >
                        <span>{msg.content}</span>
                        {isLastAssistant && (
                          <div className="flex items-center justify-start pt-1 border-t border-outline-variant/60">
                            <button
                              type="button"
                              disabled={isGenerating}
                              onClick={() => void submitQuestion('', { regenerate: true })}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-on-surface-variant hover:text-on-surface hover:bg-moss-tint disabled:opacity-50"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Regenerate</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  }

                const msgSources = msg.citations ?? [];
                const validSourceNos = new Set(
                  msgSources
                    .map((c) => Number.parseInt(c.sourceLabel, 10))
                    .filter((n) => Number.isFinite(n))
                );

                return (
                  <div
                    key={msg.id}
                    className="p-3 rounded-md bg-surface border border-outline-variant flex flex-col gap-2"
                  >
                    <ChatMessageBody
                      content={msg.content || (msg.status === 'STOPPED' ? '_Stopped before any tokens arrived._' : '')}
                      validSourceNos={validSourceNos}
                      onCitationClick={(sourceNo) => {
                        const found = msgSources.find(
                          (c) => Number.parseInt(c.sourceLabel, 10) === sourceNo
                        );
                        if (found) handleCitationClick(found);
                      }}
                    />

                    {msg.status === 'STOPPED' && (
                      <span className="inline-flex self-start px-1.5 py-0.5 rounded bg-surface-container-high font-mono text-[10px] text-on-surface-variant">
                        Stopped early
                      </span>
                    )}

                    {msgSources.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-outline-variant/60">
                        <span className="text-[10px] font-medium text-on-surface-variant uppercase mr-1">
                          Sources:
                        </span>
                        {msgSources.map((cit) => (
                          <button
                            key={cit.chunkId || cit.sourceLabel}
                            type="button"
                            onClick={() => handleCitationClick(cit)}
                            className={`px-1.5 py-0.5 rounded font-mono text-[10px] border transition-colors ${
                              selectedCitation?.chunkId && selectedCitation.chunkId === cit.chunkId
                                ? 'bg-accent-tint border-aged-brass text-on-surface font-semibold'
                                : 'bg-surface-container border-outline-variant text-on-surface-variant hover:text-on-surface'
                            }`}
                          >
                            [{cit.sourceLabel}] {cit.locator || `Page ${cit.pageNumber}`}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-outline-variant/60">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleCopyMessage(msg)}
                          aria-label="Copy answer"
                          title="Copy answer"
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-on-surface-variant hover:text-on-surface hover:bg-moss-tint"
                        >
                          {copiedMsgId === msg.id ? (
                            <Check className="w-3 h-3 text-success" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedMsgId === msg.id ? 'Copied' : 'Copy'}</span>
                        </button>
                        {isLastAssistant && (
                          <button
                            type="button"
                            disabled={isGenerating}
                            onClick={() => void submitQuestion('', { regenerate: true })}
                            aria-label="Regenerate answer"
                            title="Regenerate answer"
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-on-surface-variant hover:text-on-surface hover:bg-moss-tint disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Regenerate</span>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleFeedback(msg, 1)}
                          aria-label="Helpful answer"
                          title="Helpful"
                          className={`p-1 rounded transition-colors ${
                            msg.feedback === 1
                              ? 'bg-moss-selected text-primary'
                              : 'text-on-surface-variant hover:text-on-surface hover:bg-moss-tint'
                          }`}
                        >
                          <ThumbsUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleFeedback(msg, -1)}
                          aria-label="Unhelpful answer"
                          title="Not helpful"
                          className={`p-1 rounded transition-colors ${
                            msg.feedback === -1
                              ? 'bg-error-container text-error'
                              : 'text-on-surface-variant hover:text-on-surface hover:bg-moss-tint'
                          }`}
                        >
                          <ThumbsDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
                });
              })()}

              {isGenerating && (
                <div className="p-3 rounded-md bg-surface border border-secondary/60 flex flex-col gap-2">
                  {streamingContent ? (
                    <ChatMessageBody
                      content={streamingContent}
                      validSourceNos={new Set(streamingSources.map((s) => s.index))}
                      onCitationClick={(sourceNo) => {
                        const found = streamingSources.find((s) => s.index === sourceNo);
                        if (found) {
                          handleCitationClick({
                            sourceLabel: String(found.index),
                            documentId: found.documentId,
                            documentTitle: found.fileName,
                            pageNumber: found.pageNumber ?? 1,
                            quote: found.excerpt,
                            chunkId: found.chunkId,
                            locator: found.locator,
                          });
                        }
                      }}
                    />
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Searching documents and generating answer...</span>
                    </div>
                  )}
                </div>
              )}

              {errorState && (
                <div className="p-3 rounded bg-error-container text-xs text-on-error-container flex items-center justify-between gap-2">
                  <span>{errorState.message}</span>
                  {errorState.lastQuestion && (
                    <button
                      type="button"
                      onClick={() => void submitQuestion(errorState.lastQuestion)}
                      className="px-2 py-1 rounded bg-surface border border-outline-variant text-[11px] font-medium text-on-surface shrink-0"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}

              {/* Selected Source Reference Card */}
              {selectedCitation && (
                <div className="p-3 rounded bg-accent-tint border border-aged-brass flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-on-surface truncate">
                      {selectedCitation.documentTitle}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-[11px] text-on-surface tabular-nums">
                        [{selectedCitation.sourceLabel}] · {selectedCitation.locator || `Page ${selectedCitation.pageNumber}`}
                      </span>
                      <button
                        type="button"
                        aria-label="Close citation"
                        title="Close"
                        onClick={() => setSelectedCitation(null)}
                        className="text-on-surface-variant hover:text-on-surface"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-on-surface-variant text-pretty">
                    “{selectedCitation.quote}”
                  </p>
                  <div className="flex items-center justify-between pt-1">
                    {selectedCitation.documentId === doc.id ? (
                      <button
                        type="button"
                        onClick={() => handleCitationClick(selectedCitation)}
                        className="text-[11px] font-medium text-primary hover:underline"
                      >
                        Jump to {selectedCitation.locator || `page ${selectedCitation.pageNumber}`}
                      </button>
                    ) : (
                      <Link
                        href={`/documents/${selectedCitation.documentId}?chunk=${encodeURIComponent(selectedCitation.chunkId || '')}&page=${selectedCitation.pageNumber}`}
                        className="text-[11px] font-medium text-primary hover:underline"
                      >
                        Open {selectedCitation.documentTitle}
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        addBookmark({
                          documentId: selectedCitation.documentId,
                          documentTitle: selectedCitation.documentTitle,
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

              <div ref={chatBottomRef} />
            </div>
          </div>

          {/* Suggested Questions + Composer */}
          <div className="shrink-0 border-t border-outline-variant flex flex-col">
            <div className="px-4 py-2 bg-surface-container-high border-b border-outline-variant flex flex-wrap gap-1.5">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={isGenerating}
                  onClick={() => void submitQuestion(q)}
                  className="px-2 py-1 rounded-sm bg-surface-container border border-outline-variant text-[11px] font-medium text-on-surface hover:bg-moss-tint text-left disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitQuestion(inputText);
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
                    void submitQuestion(inputText);
                  }
                }}
                placeholder={
                  scopeMode === 'doc'
                    ? 'Ask a question about this document...'
                    : 'Ask across all ready documents in this workspace...'
                }
                className="w-full px-3 py-2 rounded bg-surface border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:bg-surface-container focus:border-secondary resize-none"
              />
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setScopeMode((prev) => (prev === 'doc' ? 'workspace' : 'doc'))
                  }
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-on-surface-variant hover:bg-moss-tint text-xs font-medium"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>
                    {scopeMode === 'doc' ? 'This document' : 'All workspace docs'}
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
                  {isGenerating ? (
                    <button
                      type="button"
                      onClick={handleStopGeneration}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-error text-white text-xs font-medium hover:opacity-90"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>Stop</span>
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!inputText.trim()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-hover disabled:opacity-50"
                    >
                      <span>Send</span>
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                  )}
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
