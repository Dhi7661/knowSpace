'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  AccountSettings,
  ActivityItem,
  AISettings,
  BookmarkCitation,
  ChatMessage,
  ChatThread,
  ComparisonResult,
  DocumentItem,
  FlashcardDeck,
  NoteItem,
  QuizSession,
  SummaryResult,
  ToolOutputRecord,
  UsageMetrics,
  Workspace,
} from '@/lib/types';
import {
  INITIAL_ACCOUNT_SETTINGS,
  INITIAL_AI_SETTINGS,
  INITIAL_BOOKMARKS,
  INITIAL_COMPARISON,
  INITIAL_FLASHCARD_DECKS,
  INITIAL_NOTES,
  INITIAL_QUIZ,
  INITIAL_SUMMARY,
} from '@/lib/seed-data';
import {
  ApiChat,
  ApiChatMessage,
  createWorkspaceChat as createWorkspaceChatApi,
  deleteChat as deleteChatApi,
  listChatMessages as listChatMessagesApi,
  listWorkspaceChats as listWorkspaceChatsApi,
  renameChat as renameChatApi,
} from '@/lib/api/chat';
import {
  ApiDocument,
  deleteDocument as deleteDocumentApi,
  listAllDocuments,
  reprocessDocument as reprocessDocumentApi,
  uploadDocument as uploadDocumentApi,
} from '@/lib/api/documents';
import {
  ApiWorkspace,
  createWorkspace as createWorkspaceApi,
  deleteWorkspace as deleteWorkspaceApi,
  listWorkspaces,
  updateWorkspace as updateWorkspaceApi,
} from '@/lib/api/workspaces';
import { getUsageSummary } from '@/lib/api/usage';
import { useAuth } from './AuthProvider';

const STORAGE_KEY = 'knowspace_state_v1';

interface LocalPersistedState {
  notes: NoteItem[];
  bookmarks: BookmarkCitation[];
  summaryResult: SummaryResult;
  quizSession: QuizSession;
  flashcardDecks: FlashcardDeck[];
  comparisonResult: ComparisonResult;
  toolOutputs: ToolOutputRecord[];
  activities: ActivityItem[];
  aiSettings: AISettings;
  accountSettings: AccountSettings;
  usage: UsageMetrics;
}

interface PersistedState extends LocalPersistedState {
  workspaces: Workspace[];
  documents: DocumentItem[];
  chats: ChatThread[];
}

interface ToastState {
  id: number;
  message: string;
  variant: 'success' | 'error' | 'info';
}

interface KnowSpaceContextValue extends PersistedState {
  hydrated: boolean;
  workspacesLoading: boolean;
  workspacesError: string | null;
  refreshWorkspaces: () => Promise<void>;
  documentsLoading: boolean;
  documentsError: string | null;
  refreshDocuments: () => Promise<void>;
  chatsLoading: boolean;
  chatsError: string | null;
  refreshChats: () => Promise<void>;
  usageLoading: boolean;
  refreshUsage: () => Promise<void>;
  loadChatMessages: (chatId: string) => Promise<ChatMessage[]>;
  setChatThreadMessages: (
    chatId: string,
    updater: (prev: ChatMessage[]) => ChatMessage[],
    nextTitle?: string
  ) => void;
  toast: ToastState | null;
  dismissToast: () => void;
  showToast: (message: string, variant?: 'success' | 'error' | 'info') => void;

  // Global modals
  isUploadModalOpen: boolean;
  uploadDefaultWorkspaceId: string | null;
  openUploadModal: (workspaceId?: string) => void;
  closeUploadModal: () => void;

  isCreateWorkspaceOpen: boolean;
  openCreateWorkspaceModal: () => void;
  closeCreateWorkspaceModal: () => void;

  isCommandSearchOpen: boolean;
  openCommandSearch: () => void;
  closeCommandSearch: () => void;

  // Workspace actions
  createWorkspace: (input: {
    name: string;
    description: string;
    visibility?: 'Shared' | 'Private';
    accentStyle?: 'primary' | 'moss' | 'accent';
    icon?: 'analytics' | 'neurology' | 'strategy' | 'book';
  }) => Promise<Workspace>;
  renameWorkspace: (
    workspaceId: string,
    input: { name?: string; description?: string | null }
  ) => Promise<Workspace>;
  deleteWorkspace: (workspaceId: string) => Promise<void>;
  togglePinWorkspace: (workspaceId: string) => void;
  createFolder: (workspaceId: string, name: string) => void;

  // Document actions
  uploadDocument: (workspaceId: string, file: File) => Promise<DocumentItem>;
  addDocument: (doc: DocumentItem) => void;
  retryFailedDocument: (docId: string) => Promise<void>;
  completeProcessingDocument: (docId: string) => void;
  deleteDocument: (docId: string) => Promise<void>;

  // Chat actions
  createChatThread: (workspaceIdOrDocId: string, title?: string) => Promise<ChatThread>;
  renameChatThread: (threadId: string, title: string) => Promise<void>;
  deleteChatThread: (threadId: string) => Promise<void>;

  // Notes & Bookmarks
  createNote: (partial?: Partial<NoteItem>) => NoteItem;
  saveNote: (note: NoteItem) => void;
  deleteNote: (noteId: string) => void;
  addBookmark: (bm: Omit<BookmarkCitation, 'id'>) => void;
  removeBookmark: (id: string) => void;

  // AI Tools
  setSummaryResult: (res: SummaryResult) => void;
  setQuizSession: (session: QuizSession) => void;
  updateQuizAnswer: (questionId: string, optionIndex: number) => void;
  submitQuiz: () => void;
  resetQuizAnswers: () => void;
  addFlashcardDeck: (deck: FlashcardDeck) => void;
  updateFlashcardStatus: (
    deckId: string,
    cardId: string,
    status: 'unseen' | 'known' | 'revision'
  ) => void;
  setComparisonResult: (res: ComparisonResult) => void;
  recordToolRun: (
    type: 'Summary' | 'Quiz' | 'Flashcards' | 'Comparison',
    title: string,
    href: string,
    activityDescription: string,
    badgeText?: string,
    badgeVariant?: 'citation' | 'numeric'
  ) => void;
  recordQuestionAsked: (docTitle: string, docId: string, pageRange?: string) => void;

  // Settings
  saveAISettings: (settings: AISettings) => void;
  resetAISettings: () => void;
  saveAccountSettings: (settings: AccountSettings) => void;
  resetDemoWorkspaceData: () => void;
}

const EMPTY_USAGE: UsageMetrics = {
  totalQuestionsAsked: 0,
  totalQuestionsDelta: '0 in last 7d',
  documentsUploaded: 0,
  pagesIndexed: 0,
  storageMb: 0,
  aiToolRuns: 0,
  summariesCount: 0,
  quizzesCount: 0,
  inputTokens: 0,
  outputTokens: 0,
  dailyQuestions: [],
  byWorkspace: [],
};

const DEFAULT_PERSISTED_STATE: LocalPersistedState = {
  notes: INITIAL_NOTES,
  bookmarks: INITIAL_BOOKMARKS,
  summaryResult: INITIAL_SUMMARY,
  quizSession: INITIAL_QUIZ,
  flashcardDecks: INITIAL_FLASHCARD_DECKS,
  comparisonResult: INITIAL_COMPARISON,
  toolOutputs: [],
  activities: [],
  aiSettings: INITIAL_AI_SETTINGS,
  accountSettings: INITIAL_ACCOUNT_SETTINGS,
  usage: EMPTY_USAGE,
};

const NOT_FOUND_ANSWER = "I couldn't find this in the documents in this workspace.";

function toDateGroup(iso: string): ChatThread['dateGroup'] {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Today';
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startToday - startTarget) / 86_400_000);
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return 'Earlier this week';
}

function formatChatTimeLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Just now';
  return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function mapApiChatMessage(msg: ApiChatMessage): ChatMessage {
  return {
    id: msg.id,
    role: msg.role === 'USER' ? 'user' : 'assistant',
    timestamp: formatChatTimeLabel(msg.createdAt),
    content: msg.content,
    status: msg.status,
    feedback:
      msg.feedback === 1 || msg.feedback === -1 ? msg.feedback : null,
    isNotFound: msg.role === 'ASSISTANT' && msg.content === NOT_FOUND_ANSWER,
    citations: msg.citations.map((c) => ({
      sourceLabel: String(c.sourceNo),
      documentId: c.documentId,
      documentTitle: c.fileName,
      pageNumber: c.pageNumber ?? 1,
      quote: c.quotedText,
      chunkId: c.chunkId,
      locator: c.locator,
    })),
  };
}

function mapApiChat(chat: ApiChat, existing?: ChatThread): ChatThread {
  return {
    id: chat.id,
    title: chat.title,
    workspaceId: chat.workspaceId,
    documentId: existing?.documentId ?? '',
    dateGroup: toDateGroup(chat.updatedAt),
    timeLabel: formatChatTimeLabel(chat.updatedAt),
    messageCount: chat._count?.messages ?? existing?.messageCount ?? 0,
    updatedAt: chat.updatedAt,
    loaded: existing?.loaded ?? false,
    messages: existing?.messages ?? [],
  };
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function inferDocFileType(fileName: string): DocumentItem['fileType'] {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'MD';
  if (lower.endsWith('.docx')) return 'DOCX';
  if (lower.endsWith('.txt')) return 'TXT';
  return 'PDF';
}

function mapApiDocument(doc: ApiDocument): DocumentItem {
  const created = new Date(doc.createdAt);
  return {
    id: doc.id,
    title: doc.originalFileName,
    fileType: inferDocFileType(doc.originalFileName),
    workspaceId: doc.workspaceId,
    folderName: 'General',
    sizeLabel: formatFileSize(doc.fileSize),
    sizeBytes: doc.fileSize,
    uploadedAt: Number.isNaN(created.getTime())
      ? 'Just now'
      : created.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    sortTimestamp: Number.isNaN(created.getTime()) ? Date.now() : created.getTime(),
    status: doc.status,
    errorMessage: doc.processingError ?? undefined,
    pageCount: doc.pageCount ?? 0,
    headerSubtitle: `${doc.originalFileName}${doc.workspaceName ? ` · ${doc.workspaceName}` : ''}`,
    pages: [],
  };
}

function mapApiWorkspace(ws: ApiWorkspace): Workspace {
  const updatedDate = new Date(ws.updatedAt);
  return {
    id: ws.id,
    name: ws.name,
    description: ws.description || 'No description provided.',
    icon: 'book',
    accentStyle: 'primary',
    pinned: false,
    visibility: 'Private',
    memberCount: 1,
    updatedLabel: Number.isNaN(updatedDate.getTime())
      ? 'Just now'
      : updatedDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    sortTimestamp: Number.isNaN(updatedDate.getTime()) ? Date.now() : updatedDate.getTime(),
    storageMb: 0,
    documentCount: ws.documentCount,
    chatCount: ws.chatCount,
    folders: [{ id: `f-${ws.id}`, name: 'General' }],
  };
}

const KnowSpaceContext = createContext<KnowSpaceContextValue | null>(null);

export function KnowSpaceProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [state, setState] = useState<LocalPersistedState>(DEFAULT_PERSISTED_STATE);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspacesLoading, setWorkspacesLoading] = useState(false);
  const [workspacesError, setWorkspacesError] = useState<string | null>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [documentsError, setDocumentsError] = useState<string | null>(null);
  const [chats, setChats] = useState<ChatThread[]>([]);
  const [chatsLoading, setChatsLoading] = useState(false);
  const [chatsError, setChatsError] = useState<string | null>(null);
  const [usage, setUsage] = useState<UsageMetrics>(EMPTY_USAGE);
  const [usageLoading, setUsageLoading] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [uploadDefaultWorkspaceId, setUploadDefaultWorkspaceId] = useState<string | null>(null);
  const [isCreateWorkspaceOpen, setIsCreateWorkspaceOpen] = useState(false);
  const [isCommandSearchOpen, setIsCommandSearchOpen] = useState(false);

  const refreshWorkspaces = useCallback(async () => {
    if (!user) {
      setWorkspaces([]);
      setWorkspacesError(null);
      return;
    }
    setWorkspacesLoading(true);
    setWorkspacesError(null);
    try {
      const data = await listWorkspaces();
      setWorkspaces(data.workspaces.map(mapApiWorkspace));
    } catch (err) {
      setWorkspacesError(
        err instanceof Error ? err.message : 'Unable to load workspaces.'
      );
    } finally {
      setWorkspacesLoading(false);
    }
  }, [user]);

  const refreshDocuments = useCallback(async () => {
    if (!user) {
      setDocuments([]);
      setDocumentsError(null);
      return;
    }
    setDocumentsLoading(true);
    setDocumentsError(null);
    try {
      const data = await listAllDocuments();
      setDocuments(data.documents.map(mapApiDocument));
    } catch (err) {
      setDocumentsError(
        err instanceof Error ? err.message : 'Unable to load documents.'
      );
    } finally {
      setDocumentsLoading(false);
    }
  }, [user]);

  const refreshChatsForWorkspaces = useCallback(
    async (wsList: Workspace[]) => {
      if (!user) {
        setChats([]);
        setChatsError(null);
        return;
      }
      if (wsList.length === 0) {
        setChats([]);
        setChatsError(null);
        return;
      }
      setChatsLoading(true);
      setChatsError(null);
      try {
        const results = await Promise.all(
          wsList.map((ws) => listWorkspaceChatsApi(ws.id))
        );
        const flatChats = results.flatMap((r) => r.chats);
        flatChats.sort(
          (a, b) =>
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
        setChats((prev) => {
          const prevMap = new Map(prev.map((c) => [c.id, c]));
          return flatChats.map((c) => mapApiChat(c, prevMap.get(c.id)));
        });
      } catch (err) {
        setChatsError(
          err instanceof Error ? err.message : 'Unable to load chats.'
        );
      } finally {
        setChatsLoading(false);
      }
    },
    [user]
  );

  const refreshChats = useCallback(async () => {
    await refreshChatsForWorkspaces(workspaces);
  }, [refreshChatsForWorkspaces, workspaces]);

  const refreshUsage = useCallback(async () => {
    if (!user) {
      setUsage(EMPTY_USAGE);
      return;
    }
    setUsageLoading(true);
    try {
      const data = await getUsageSummary();
      setUsage(data.usage);
    } catch {
      // Keep existing usage metrics if transient error occurs
    } finally {
      setUsageLoading(false);
    }
  }, [user]);

  const loadChatMessages = useCallback(async (chatId: string): Promise<ChatMessage[]> => {
    const data = await listChatMessagesApi(chatId);
    const mapped = data.messages.map(mapApiChatMessage);
    setChats((prev) =>
      prev.map((thread) =>
        thread.id === chatId
          ? {
              ...thread,
              loaded: true,
              messageCount: mapped.length,
              messages: mapped,
            }
          : thread
      )
    );
    return mapped;
  }, []);

  const setChatThreadMessages = useCallback(
    (
      chatId: string,
      updater: (prev: ChatMessage[]) => ChatMessage[],
      nextTitle?: string
    ) => {
      const nowIso = new Date().toISOString();
      setChats((prev) =>
        prev.map((thread) => {
          if (thread.id !== chatId) return thread;
          const nextMessages = updater(thread.messages);
          return {
            ...thread,
            title: nextTitle ?? thread.title,
            dateGroup: 'Today',
            timeLabel: formatChatTimeLabel(nowIso),
            updatedAt: nowIso,
            messageCount: nextMessages.length,
            loaded: true,
            messages: nextMessages,
          };
        })
      );
    },
    []
  );

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    listWorkspaces()
      .then((data) => {
        if (!cancelled) {
          const mappedWs = data.workspaces.map(mapApiWorkspace);
          setWorkspaces(mappedWs);
          setWorkspacesError(null);
          void refreshChatsForWorkspaces(mappedWs);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setWorkspacesError(
            err instanceof Error ? err.message : 'Unable to load workspaces.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setWorkspacesLoading(false);
      });
    listAllDocuments()
      .then((data) => {
        if (!cancelled) {
          setDocuments(data.documents.map(mapApiDocument));
          setDocumentsError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setDocumentsError(
            err instanceof Error ? err.message : 'Unable to load documents.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setDocumentsLoading(false);
      });
    getUsageSummary()
      .then((data) => {
        if (!cancelled) {
          setUsage(data.usage);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user, refreshChatsForWorkspaces]);

  // Poll every 3 seconds while any document is QUEUED, EXTRACTING, or EMBEDDING
  const hasPendingDocs = documents.some(
    (d) => d.status === 'QUEUED' || d.status === 'EXTRACTING' || d.status === 'EMBEDDING'
  );
  useEffect(() => {
    if (!user || !hasPendingDocs) return;
    const timer = window.setInterval(() => {
      listAllDocuments()
        .then((data) => {
          setDocuments(data.documents.map(mapApiDocument));
        })
        .catch(() => undefined);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [user, hasPendingDocs]);

  // Load persisted state from localStorage once on mount
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<PersistedState>;
          const {
            workspaces: _ignoredWs,
            documents: _ignoredDocs,
            chats: _ignoredChats,
            usage: _ignoredUsage,
            toolOutputs: _ignoredToolOutputs,
            activities: _ignoredActivities,
            ...rest
          } = parsed;
          void _ignoredWs;
          void _ignoredDocs;
          void _ignoredChats;
          void _ignoredUsage;
          void _ignoredToolOutputs;
          void _ignoredActivities;
          setState((prev) => ({
            ...prev,
            ...rest,
          }));
        }
      } catch {
        // Ignore corrupt local storage
      } finally {
        setHydrated(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Save to localStorage whenever state updates after hydration
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state, hydrated]);

  // Apply theme attribute to document root
  const theme = state.accountSettings.theme;
  useEffect(() => {
    if (theme === 'High-contrast Parchment') {
      document.documentElement.setAttribute('data-theme', 'high-contrast');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
  }, [theme]);

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Auto-dismiss toast
  const toastId = toast?.id;
  useEffect(() => {
    if (!toastId) return;
    const timer = window.setTimeout(() => {
      setToast((curr) => (curr?.id === toastId ? null : curr));
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [toastId]);

  const showToast = useCallback(
    (message: string, variant: 'success' | 'error' | 'info' = 'success') => {
      setToast({ id: Date.now(), message, variant });
    },
    []
  );

  const dismissToast = useCallback(() => setToast(null), []);

  const openUploadModal = useCallback((workspaceId?: string) => {
    setUploadDefaultWorkspaceId(workspaceId || null);
    setIsUploadModalOpen(true);
  }, []);

  const closeUploadModal = useCallback(() => {
    setIsUploadModalOpen(false);
    setUploadDefaultWorkspaceId(null);
  }, []);

  const openCreateWorkspaceModal = useCallback(() => setIsCreateWorkspaceOpen(true), []);
  const closeCreateWorkspaceModal = useCallback(() => setIsCreateWorkspaceOpen(false), []);
  const openCommandSearch = useCallback(() => setIsCommandSearchOpen(true), []);
  const closeCommandSearch = useCallback(() => setIsCommandSearchOpen(false), []);

  const createWorkspace = useCallback(
    async (input: {
      name: string;
      description: string;
      visibility?: 'Shared' | 'Private';
      accentStyle?: 'primary' | 'moss' | 'accent';
      icon?: 'analytics' | 'neurology' | 'strategy' | 'book';
    }) => {
      const data = await createWorkspaceApi({
        name: input.name.trim(),
        description: input.description.trim() || undefined,
      });
      const ws = {
        ...mapApiWorkspace(data.workspace),
        ...(input.visibility ? { visibility: input.visibility } : {}),
        ...(input.accentStyle ? { accentStyle: input.accentStyle } : {}),
        ...(input.icon ? { icon: input.icon } : {}),
      };
      setWorkspaces((prev) => [ws, ...prev]);
      showToast(`Created workspace "${ws.name}"`);
      return ws;
    },
    [showToast]
  );

  const renameWorkspace = useCallback(
    async (
      workspaceId: string,
      input: { name?: string; description?: string | null }
    ) => {
      const data = await updateWorkspaceApi(workspaceId, input);
      const updated = mapApiWorkspace(data.workspace);
      setWorkspaces((prev) =>
        prev.map((ws) =>
          ws.id === workspaceId
            ? {
                ...ws,
                name: updated.name,
                description: updated.description,
                updatedLabel: updated.updatedLabel,
                sortTimestamp: updated.sortTimestamp,
                documentCount: updated.documentCount,
                chatCount: updated.chatCount,
              }
            : ws
        )
      );
      showToast(`Updated workspace "${updated.name}"`);
      return updated;
    },
    [showToast]
  );

  const deleteWorkspace = useCallback(
    async (workspaceId: string) => {
      await deleteWorkspaceApi(workspaceId);
      setWorkspaces((prev) => prev.filter((ws) => ws.id !== workspaceId));
      setDocuments((prev) => prev.filter((d) => d.workspaceId !== workspaceId));
      void refreshUsage();
      showToast('Workspace deleted', 'info');
    },
    [refreshUsage, showToast]
  );

  const togglePinWorkspace = useCallback((workspaceId: string) => {
    setWorkspaces((prev) =>
      prev.map((ws) => (ws.id === workspaceId ? { ...ws, pinned: !ws.pinned } : ws))
    );
  }, []);

  const createFolder = useCallback(
    (workspaceId: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setWorkspaces((prev) =>
        prev.map((ws) => {
          if (ws.id !== workspaceId) return ws;
          if (ws.folders.some((f) => f.name.toLowerCase() === trimmed.toLowerCase())) {
            return ws;
          }
          return {
            ...ws,
            updatedLabel: 'Just now',
            sortTimestamp: Date.now(),
            folders: [...ws.folders, { id: `f-${Date.now()}`, name: trimmed }],
          };
        })
      );
      showToast(`Folder "${trimmed}" added`);
    },
    [showToast]
  );

  const uploadDocument = useCallback(
    async (workspaceId: string, file: File) => {
      const data = await uploadDocumentApi(workspaceId, file);
      const mapped = mapApiDocument(data.document);
      setDocuments((prev) => [mapped, ...prev]);
      setWorkspaces((prev) =>
        prev.map((ws) =>
          ws.id === workspaceId
            ? {
                ...ws,
                updatedLabel: 'Just now',
                sortTimestamp: Date.now(),
                documentCount: (ws.documentCount ?? 0) + 1,
              }
            : ws
        )
      );
      showToast(`Uploaded "${mapped.title}" (queued)`);
      void refreshUsage();
      return mapped;
    },
    [refreshUsage, showToast]
  );

  const addDocument = useCallback(
    (doc: DocumentItem) => {
      setDocuments((prev) => [doc, ...prev]);
      showToast(`Added "${doc.title}"`);
    },
    [showToast]
  );

  const retryFailedDocument = useCallback(
    async (docId: string) => {
      try {
        const data = await reprocessDocumentApi(docId);
        const mapped = mapApiDocument(data.document);
        setDocuments((prev) => prev.map((d) => (d.id === docId ? mapped : d)));
        showToast(`Reprocessing "${mapped.title}"...`);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Unable to reprocess document.',
          'error'
        );
      }
    },
    [showToast]
  );

  const completeProcessingDocument = useCallback(
    (_docId: string) => {
      showToast('Ingestion pipeline will be enabled in M4.', 'info');
    },
    [showToast]
  );

  const deleteDocument = useCallback(
    async (docId: string) => {
      const target = documents.find((d) => d.id === docId);
      await deleteDocumentApi(docId);
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
      if (target) {
        setWorkspaces((prev) =>
          prev.map((ws) =>
            ws.id === target.workspaceId
              ? {
                  ...ws,
                  documentCount: Math.max(0, (ws.documentCount ?? 1) - 1),
                }
              : ws
          )
        );
      }
      showToast('Document deleted', 'info');
      void refreshUsage();
    },
    [documents, refreshUsage, showToast]
  );

  const createChatThread = useCallback(
    async (workspaceIdOrDocId: string, title?: string): Promise<ChatThread> => {
      const doc = documents.find((d) => d.id === workspaceIdOrDocId);
      const workspaceId = doc?.workspaceId || workspaceIdOrDocId || workspaces[0]?.id;
      if (!workspaceId) {
        throw new Error('No workspace available for chat.');
      }
      const data = await createWorkspaceChatApi(workspaceId, title?.trim() || undefined);
      const mapped: ChatThread = {
        ...mapApiChat(data.chat),
        documentId: doc?.id || documents.find((d) => d.workspaceId === workspaceId)?.id || '',
        loaded: true,
      };
      setChats((prev) => [mapped, ...prev]);
      setWorkspaces((prev) =>
        prev.map((ws) =>
          ws.id === workspaceId
            ? { ...ws, chatCount: (ws.chatCount ?? 0) + 1 }
            : ws
        )
      );
      return mapped;
    },
    [documents, workspaces]
  );

  const renameChatThread = useCallback(
    async (threadId: string, title: string) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      const data = await renameChatApi(threadId, trimmed);
      setChats((prev) =>
        prev.map((t) =>
          t.id === threadId ? { ...t, title: data.chat.title } : t
        )
      );
      showToast('Chat renamed');
    },
    [showToast]
  );

  const deleteChatThread = useCallback(
    async (threadId: string) => {
      const target = chats.find((c) => c.id === threadId);
      await deleteChatApi(threadId);
      setChats((prev) => prev.filter((t) => t.id !== threadId));
      if (target) {
        setWorkspaces((prev) =>
          prev.map((ws) =>
            ws.id === target.workspaceId
              ? { ...ws, chatCount: Math.max(0, (ws.chatCount ?? 1) - 1) }
              : ws
          )
        );
      }
      showToast('Conversation deleted', 'info');
    },
    [chats, showToast]
  );

  const createNote = useCallback(
    (partial?: Partial<NoteItem>): NoteItem => {
      const note: NoteItem = {
        id: `note-${Date.now()}`,
        title: partial?.title || 'Untitled Research Note',
        workspaceId: partial?.workspaceId || workspaces[0]?.id || '',
        documentId: partial?.documentId,
        tags: partial?.tags || ['#research'],
        updatedLabel: 'Updated just now',
        sortTimestamp: Date.now(),
        heading: partial?.heading || 'Key observations',
        body: partial?.body || '',
        bullets: partial?.bullets || [],
        footerNote: partial?.footerNote || '',
        inlineCitation: partial?.inlineCitation,
      };
      setState((prev) => ({
        ...prev,
        notes: [note, ...prev.notes],
      }));
      showToast(`Created note "${note.title}"`);
      return note;
    },
    [workspaces, showToast]
  );

  const saveNote = useCallback(
    (note: NoteItem) => {
      setState((prev) => {
        const exists = prev.notes.some((n) => n.id === note.id);
        const updated: NoteItem = {
          ...note,
          updatedLabel: 'Saved just now',
          sortTimestamp: Date.now(),
        };
        return {
          ...prev,
          notes: exists
            ? prev.notes.map((n) => (n.id === note.id ? updated : n))
            : [updated, ...prev.notes],
        };
      });
      showToast('Note saved');
    },
    [showToast]
  );

  const deleteNote = useCallback(
    (noteId: string) => {
      setState((prev) => ({
        ...prev,
        notes: prev.notes.filter((n) => n.id !== noteId),
      }));
      showToast('Note deleted', 'info');
    },
    [showToast]
  );

  const addBookmark = useCallback(
    (bm: Omit<BookmarkCitation, 'id'>) => {
      setState((prev) => ({
        ...prev,
        bookmarks: [{ ...bm, id: `bm-${Date.now()}` }, ...prev.bookmarks],
      }));
      showToast(`Bookmarked p. ${bm.pageNumber} from ${bm.documentTitle}`);
    },
    [showToast]
  );

  const removeBookmark = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        bookmarks: prev.bookmarks.filter((b) => b.id !== id),
      }));
      showToast('Bookmark removed', 'info');
    },
    [showToast]
  );

  const setSummaryResult = useCallback((summaryResult: SummaryResult) => {
    setState((prev) => ({ ...prev, summaryResult }));
  }, []);

  const setQuizSession = useCallback((quizSession: QuizSession) => {
    setState((prev) => ({ ...prev, quizSession }));
  }, []);

  const updateQuizAnswer = useCallback((questionId: string, optionIndex: number) => {
    setState((prev) => ({
      ...prev,
      quizSession: {
        ...prev.quizSession,
        answers: {
          ...prev.quizSession.answers,
          [questionId]: optionIndex,
        },
      },
    }));
  }, []);

  const submitQuiz = useCallback(() => {
    setState((prev) => ({
      ...prev,
      quizSession: {
        ...prev.quizSession,
        submitted: true,
      },
    }));
  }, []);

  const resetQuizAnswers = useCallback(() => {
    setState((prev) => ({
      ...prev,
      quizSession: {
        ...prev.quizSession,
        answers: {},
        submitted: false,
      },
    }));
  }, []);

  const addFlashcardDeck = useCallback((deck: FlashcardDeck) => {
    setState((prev) => ({
      ...prev,
      flashcardDecks: [deck, ...prev.flashcardDecks],
    }));
  }, []);

  const updateFlashcardStatus = useCallback(
    (deckId: string, cardId: string, status: 'unseen' | 'known' | 'revision') => {
      setState((prev) => ({
        ...prev,
        flashcardDecks: prev.flashcardDecks.map((deck) =>
          deck.id !== deckId
            ? deck
            : {
                ...deck,
                cards: deck.cards.map((c) => (c.id === cardId ? { ...c, status } : c)),
              }
        ),
      }));
    },
    []
  );

  const setComparisonResult = useCallback((comparisonResult: ComparisonResult) => {
    setState((prev) => ({ ...prev, comparisonResult }));
  }, []);

  const recordToolRun = useCallback(
    (
      type: 'Summary' | 'Quiz' | 'Flashcards' | 'Comparison',
      title: string,
      href: string,
      activityDescription: string,
      badgeText?: string,
      badgeVariant: 'citation' | 'numeric' = 'numeric'
    ) => {
      const iconMap = {
        Summary: 'summarize',
        Quiz: 'quiz',
        Flashcards: 'style',
        Comparison: 'compare_arrows',
      } as const;

      setState((prev) => {
        const output: ToolOutputRecord = {
          id: `to-${Date.now()}`,
          type,
          title,
          timestampLabel: 'Just now',
          href,
        };
        const act: ActivityItem = {
          id: `act-${Date.now()}`,
          icon: iconMap[type],
          description: activityDescription,
          badgeText,
          badgeVariant,
          timeLabel: 'Just now',
          href,
        };
        return {
          ...prev,
          toolOutputs: [output, ...prev.toolOutputs.slice(0, 11)],
          activities: [act, ...prev.activities.slice(0, 14)],
        };
      });
      void refreshUsage();
    },
    [refreshUsage]
  );

  const recordQuestionAsked = useCallback(
    (docTitle: string, docId: string, pageRange?: string) => {
      setState((prev) => {
        const act: ActivityItem = {
          id: `act-${Date.now()}`,
          icon: 'forum',
          description: `Asked a question about ${docTitle}.`,
          badgeText: pageRange || 'Grounded',
          badgeVariant: 'citation',
          timeLabel: 'Just now',
          href: `/documents/${docId}`,
        };
        return {
          ...prev,
          activities: [act, ...prev.activities.slice(0, 14)],
        };
      });
      void refreshUsage();
    },
    [refreshUsage]
  );

  const saveAISettings = useCallback(
    (aiSettings: AISettings) => {
      setState((prev) => ({ ...prev, aiSettings }));
      showToast('AI settings saved');
    },
    [showToast]
  );

  const resetAISettings = useCallback(() => {
    setState((prev) => ({ ...prev, aiSettings: INITIAL_AI_SETTINGS }));
    showToast('AI settings restored to defaults', 'info');
  }, [showToast]);

  const saveAccountSettings = useCallback(
    (accountSettings: AccountSettings) => {
      setState((prev) => ({ ...prev, accountSettings }));
      showToast('Account settings updated');
    },
    [showToast]
  );

  const resetDemoWorkspaceData = useCallback(() => {
    setState(DEFAULT_PERSISTED_STATE);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
    showToast('All workspace data reset to clean state', 'info');
  }, [showToast]);

  const visibleWorkspaces = user ? workspaces : [];
  const visibleWorkspacesLoading = user ? workspacesLoading : false;
  const visibleWorkspacesError = user ? workspacesError : null;
  const visibleDocuments = user ? documents : [];
  const visibleDocumentsLoading = user ? documentsLoading : false;
  const visibleDocumentsError = user ? documentsError : null;
  const visibleChats = useMemo(() => {
    if (!user) return [];
    return chats.map((chat) => {
      if (chat.documentId) return chat;
      const fallbackDoc = documents.find((d) => d.workspaceId === chat.workspaceId);
      return fallbackDoc ? { ...chat, documentId: fallbackDoc.id } : chat;
    });
  }, [user, chats, documents]);

  return (
    <KnowSpaceContext.Provider
      value={{
        ...state,
        workspaces: visibleWorkspaces,
        workspacesLoading: visibleWorkspacesLoading,
        workspacesError: visibleWorkspacesError,
        refreshWorkspaces,
        documents: visibleDocuments,
        documentsLoading: visibleDocumentsLoading,
        documentsError: visibleDocumentsError,
        refreshDocuments,
        chats: visibleChats,
        chatsLoading: user ? chatsLoading : false,
        chatsError: user ? chatsError : null,
        refreshChats,
        usage: user ? usage : EMPTY_USAGE,
        usageLoading: user ? usageLoading : false,
        refreshUsage,
        loadChatMessages,
        setChatThreadMessages,
        hydrated,
        toast,
        dismissToast,
        showToast,
        isUploadModalOpen,
        uploadDefaultWorkspaceId,
        openUploadModal,
        closeUploadModal,
        isCreateWorkspaceOpen,
        openCreateWorkspaceModal,
        closeCreateWorkspaceModal,
        isCommandSearchOpen,
        openCommandSearch,
        closeCommandSearch,
        createWorkspace,
        renameWorkspace,
        deleteWorkspace,
        togglePinWorkspace,
        createFolder,
        uploadDocument,
        addDocument,
        retryFailedDocument,
        completeProcessingDocument,
        deleteDocument,
        createChatThread,
        renameChatThread,
        deleteChatThread,
        createNote,
        saveNote,
        deleteNote,
        addBookmark,
        removeBookmark,
        setSummaryResult,
        setQuizSession,
        updateQuizAnswer,
        submitQuiz,
        resetQuizAnswers,
        addFlashcardDeck,
        updateFlashcardStatus,
        setComparisonResult,
        recordToolRun,
        recordQuestionAsked,
        saveAISettings,
        resetAISettings,
        saveAccountSettings,
        resetDemoWorkspaceData,
      }}
    >
      {children}
    </KnowSpaceContext.Provider>
  );
}

export function useKnowSpace() {
  const ctx = useContext(KnowSpaceContext);
  if (!ctx) {
    throw new Error('useKnowSpace must be used within a KnowSpaceProvider');
  }
  return ctx;
}
