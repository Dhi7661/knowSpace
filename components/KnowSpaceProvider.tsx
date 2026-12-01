'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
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
  INITIAL_ACTIVITIES,
  INITIAL_AI_SETTINGS,
  INITIAL_BOOKMARKS,
  INITIAL_CHATS,
  INITIAL_COMPARISON,
  INITIAL_DOCUMENTS,
  INITIAL_FLASHCARD_DECKS,
  INITIAL_NOTES,
  INITIAL_QUIZ,
  INITIAL_SUMMARY,
  INITIAL_TOOL_OUTPUTS,
  INITIAL_USAGE,
  INITIAL_WORKSPACES,
} from '@/lib/seed-data';

const STORAGE_KEY = 'knowspace_state_v1';

interface PersistedState {
  workspaces: Workspace[];
  documents: DocumentItem[];
  chats: ChatThread[];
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

interface ToastState {
  id: number;
  message: string;
  variant: 'success' | 'error' | 'info';
}

interface KnowSpaceContextValue extends PersistedState {
  hydrated: boolean;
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
    visibility: 'Shared' | 'Private';
    accentStyle?: 'primary' | 'moss' | 'accent';
    icon?: 'analytics' | 'neurology' | 'strategy' | 'book';
  }) => Workspace;
  togglePinWorkspace: (workspaceId: string) => void;
  createFolder: (workspaceId: string, name: string) => void;

  // Document actions
  addDocument: (doc: DocumentItem) => void;
  retryFailedDocument: (docId: string) => void;
  completeProcessingDocument: (docId: string) => void;
  deleteDocument: (docId: string) => void;

  // Chat actions
  createChatThread: (documentId: string, title?: string) => ChatThread;
  appendChatMessages: (
    threadId: string,
    userMessage: ChatMessage,
    assistantMessage: ChatMessage
  ) => void;
  renameChatThread: (threadId: string, title: string) => void;
  deleteChatThread: (threadId: string) => void;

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

const DEFAULT_PERSISTED_STATE: PersistedState = {
  workspaces: INITIAL_WORKSPACES,
  documents: INITIAL_DOCUMENTS,
  chats: INITIAL_CHATS,
  notes: INITIAL_NOTES,
  bookmarks: INITIAL_BOOKMARKS,
  summaryResult: INITIAL_SUMMARY,
  quizSession: INITIAL_QUIZ,
  flashcardDecks: INITIAL_FLASHCARD_DECKS,
  comparisonResult: INITIAL_COMPARISON,
  toolOutputs: INITIAL_TOOL_OUTPUTS,
  activities: INITIAL_ACTIVITIES,
  aiSettings: INITIAL_AI_SETTINGS,
  accountSettings: INITIAL_ACCOUNT_SETTINGS,
  usage: INITIAL_USAGE,
};

const KnowSpaceContext = createContext<KnowSpaceContextValue | null>(null);

export function KnowSpaceProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedState>(DEFAULT_PERSISTED_STATE);
  const [hydrated, setHydrated] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [uploadDefaultWorkspaceId, setUploadDefaultWorkspaceId] = useState<string | null>(null);
  const [isCreateWorkspaceOpen, setIsCreateWorkspaceOpen] = useState(false);
  const [isCommandSearchOpen, setIsCommandSearchOpen] = useState(false);

  // Load persisted state from localStorage once on mount
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<PersistedState>;
          setState((prev) => ({
            ...prev,
            ...parsed,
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
    (input: {
      name: string;
      description: string;
      visibility: 'Shared' | 'Private';
      accentStyle?: 'primary' | 'moss' | 'accent';
      icon?: 'analytics' | 'neurology' | 'strategy' | 'book';
    }) => {
      const ws: Workspace = {
        id: `ws-${Date.now()}`,
        name: input.name.trim(),
        description:
          input.description.trim() ||
          'Curated document collection and citation-grounded research notes.',
        icon: input.icon || 'book',
        accentStyle: input.accentStyle || 'primary',
        pinned: false,
        visibility: input.visibility,
        memberCount: input.visibility === 'Shared' ? 2 : 1,
        updatedLabel: 'Just now',
        sortTimestamp: Date.now(),
        storageMb: 0,
        folders: [{ id: `f-${Date.now()}`, name: 'General' }],
      };
      setState((prev) => ({
        ...prev,
        workspaces: [ws, ...prev.workspaces],
      }));
      showToast(`Created workspace "${ws.name}"`);
      return ws;
    },
    [showToast]
  );

  const togglePinWorkspace = useCallback((workspaceId: string) => {
    setState((prev) => ({
      ...prev,
      workspaces: prev.workspaces.map((ws) =>
        ws.id === workspaceId ? { ...ws, pinned: !ws.pinned } : ws
      ),
    }));
  }, []);

  const createFolder = useCallback(
    (workspaceId: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setState((prev) => ({
        ...prev,
        workspaces: prev.workspaces.map((ws) => {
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
        }),
      }));
      showToast(`Folder "${trimmed}" added`);
    },
    [showToast]
  );

  const addDocument = useCallback(
    (doc: DocumentItem) => {
      setState((prev) => {
        const sizeMb = Math.max(1, Math.round(doc.sizeBytes / (1024 * 1024)));
        const newActivity: ActivityItem = {
          id: `act-${Date.now()}`,
          icon: 'upload_file',
          description: `Uploaded ${doc.title} (${doc.pageCount} ${doc.pageCount === 1 ? 'page' : 'pages'}).`,
          badgeText: doc.status === 'Indexed' ? 'Indexed' : doc.status,
          badgeVariant: 'numeric',
          timeLabel: 'Just now',
          href: `/documents/${doc.id}`,
        };
        return {
          ...prev,
          documents: [doc, ...prev.documents],
          workspaces: prev.workspaces.map((ws) =>
            ws.id === doc.workspaceId
              ? {
                  ...ws,
                  updatedLabel: 'Just now',
                  sortTimestamp: Date.now(),
                  storageMb: ws.storageMb + sizeMb,
                }
              : ws
          ),
          activities: [newActivity, ...prev.activities.slice(0, 14)],
          usage: {
            ...prev.usage,
            documentsUploaded: prev.usage.documentsUploaded + 1,
            pagesIndexed: prev.usage.pagesIndexed + doc.pageCount,
          },
        };
      });
      showToast(`Indexed "${doc.title}"`);
    },
    [showToast]
  );

  const retryFailedDocument = useCallback(
    (docId: string) => {
      setState((prev) => ({
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === docId
            ? {
                ...d,
                status: 'Indexed',
                errorMessage: undefined,
                progress: undefined,
                uploadedAt: 'Just now',
                sortTimestamp: Date.now(),
              }
            : d
        ),
      }));
      showToast('Document re-indexed successfully');
    },
    [showToast]
  );

  const completeProcessingDocument = useCallback(
    (docId: string) => {
      setState((prev) => ({
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === docId
            ? {
                ...d,
                status: 'Indexed',
                progress: undefined,
                uploadedAt: 'Just now',
                sortTimestamp: Date.now(),
              }
            : d
        ),
      }));
      showToast('Document indexing completed');
    },
    [showToast]
  );

  const deleteDocument = useCallback(
    (docId: string) => {
      setState((prev) => ({
        ...prev,
        documents: prev.documents.filter((d) => d.id !== docId),
      }));
      showToast('Document removed from library', 'info');
    },
    [showToast]
  );

  const createChatThread = useCallback(
    (documentId: string, title?: string): ChatThread => {
      const doc =
        state.documents.find((d) => d.id === documentId) || state.documents[0];
      const newThread: ChatThread = {
        id: `chat-${Date.now()}`,
        title: title?.trim() || `Discussion on ${doc?.title || 'Document'}`,
        workspaceId: doc?.workspaceId || state.workspaces[0]?.id || 'ws-product',
        documentId: doc?.id || documentId,
        dateGroup: 'Today',
        timeLabel: 'Just now',
        messages: [],
      };
      setState((prev) => ({
        ...prev,
        chats: [newThread, ...prev.chats],
      }));
      return newThread;
    },
    [state.documents, state.workspaces]
  );

  const appendChatMessages = useCallback(
    (threadId: string, userMessage: ChatMessage, assistantMessage: ChatMessage) => {
      setState((prev) => ({
        ...prev,
        chats: prev.chats.map((thread) => {
          if (thread.id !== threadId) return thread;
          const isFirst = thread.messages.length === 0;
          const autoTitle =
            isFirst && userMessage.content.length > 0
              ? userMessage.content.slice(0, 56)
              : thread.title;
          return {
            ...thread,
            title: autoTitle,
            dateGroup: 'Today',
            timeLabel: 'Just now',
            messages: [...thread.messages, userMessage, assistantMessage],
          };
        }),
      }));
    },
    []
  );

  const renameChatThread = useCallback((threadId: string, title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    setState((prev) => ({
      ...prev,
      chats: prev.chats.map((t) => (t.id === threadId ? { ...t, title: trimmed } : t)),
    }));
  }, []);

  const deleteChatThread = useCallback(
    (threadId: string) => {
      setState((prev) => ({
        ...prev,
        chats: prev.chats.filter((t) => t.id !== threadId),
      }));
      showToast('Conversation deleted', 'info');
    },
    [showToast]
  );

  const createNote = useCallback(
    (partial?: Partial<NoteItem>): NoteItem => {
      const note: NoteItem = {
        id: `note-${Date.now()}`,
        title: partial?.title || 'Untitled Research Note',
        workspaceId: partial?.workspaceId || state.workspaces[0]?.id || 'ws-product',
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
    [state.workspaces, showToast]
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
          usage: {
            ...prev.usage,
            aiToolRuns: prev.usage.aiToolRuns + 1,
            summariesCount:
              type === 'Summary' ? prev.usage.summariesCount + 1 : prev.usage.summariesCount,
            quizzesCount:
              type === 'Quiz' ? prev.usage.quizzesCount + 1 : prev.usage.quizzesCount,
          },
        };
      });
    },
    []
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
        const updatedDaily = prev.usage.dailyQuestions.map((item, idx) =>
          idx === prev.usage.dailyQuestions.length - 1
            ? { ...item, count: item.count + 1 }
            : item
        );
        return {
          ...prev,
          activities: [act, ...prev.activities.slice(0, 14)],
          usage: {
            ...prev.usage,
            totalQuestionsAsked: prev.usage.totalQuestionsAsked + 1,
            dailyQuestions: updatedDaily,
          },
        };
      });
    },
    []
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

  return (
    <KnowSpaceContext.Provider
      value={{
        ...state,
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
        togglePinWorkspace,
        createFolder,
        addDocument,
        retryFailedDocument,
        completeProcessingDocument,
        deleteDocument,
        createChatThread,
        appendChatMessages,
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
