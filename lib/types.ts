export type DocumentStatus =
  | 'QUEUED'
  | 'EXTRACTING'
  | 'EMBEDDING'
  | 'READY'
  | 'FAILED'
  | 'Indexed'
  | 'Processing'
  | 'Failed';
export type DocumentFileType = 'PDF' | 'DOCX' | 'MD' | 'TXT';

export interface DocumentTable {
  headers: string[];
  rows: string[][];
}

export interface DocumentPage {
  pageNumber: number;
  sectionTitle: string;
  paragraphs: string[];
  highlightedCitation?: {
    label: string;
    text: string;
  };
  subSectionTitle?: string;
  subParagraphs?: string[];
  table?: DocumentTable;
}

export interface DocumentItem {
  id: string;
  title: string;
  fileType: DocumentFileType;
  workspaceId: string;
  folderName: string;
  sizeLabel: string;
  sizeBytes: number;
  uploadedAt: string;
  sortTimestamp: number;
  status: DocumentStatus;
  progress?: number;
  errorMessage?: string;
  pageCount: number;
  headerSubtitle: string;
  pages: DocumentPage[];
}

export interface Workspace {
  id: string;
  name: string;
  description: string;
  icon: 'analytics' | 'neurology' | 'strategy' | 'book';
  accentStyle: 'primary' | 'moss' | 'accent';
  pinned: boolean;
  visibility: 'Shared' | 'Private';
  memberCount: number;
  updatedLabel: string;
  sortTimestamp: number;
  storageMb: number;
  documentCount?: number;
  chatCount?: number;
  folders: {
    id: string;
    name: string;
  }[];
}

export interface CitationRef {
  sourceLabel: string;
  documentId: string;
  documentTitle: string;
  pageNumber: number;
  quote: string;
  chunkId?: string;
  locator?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  timestamp: string;
  content: string;
  keyFindings?: string[];
  citations?: CitationRef[];
  status?: 'COMPLETE' | 'STOPPED' | 'ERROR';
  feedback?: 1 | -1 | null;
  isNotFound?: boolean;
}

export interface ChatThread {
  id: string;
  title: string;
  workspaceId: string;
  documentId: string;
  documentCountLabel?: string;
  dateGroup: 'Today' | 'Yesterday' | 'Earlier this week';
  timeLabel: string;
  messageCount?: number;
  updatedAt?: string;
  loaded?: boolean;
  messages: ChatMessage[];
}

export interface NoteItem {
  id: string;
  title: string;
  workspaceId: string;
  documentId?: string;
  tags: string[];
  updatedLabel: string;
  sortTimestamp: number;
  heading: string;
  body: string;
  bullets: string[];
  footerNote: string;
  inlineCitation?: string;
}

export interface BookmarkCitation {
  id: string;
  documentId: string;
  documentTitle: string;
  pageNumber: number;
  excerpt: string;
}

export interface SummaryResult {
  id: string;
  documentIds: string[];
  documentTitles: string[];
  summaryType: 'Quick overview' | 'Detailed summary' | 'Key points' | 'Executive summary';
  length: 'Concise' | 'Standard' | 'Detailed';
  generatedAt: string;
  pagesAnalyzed: number;
  overview: string;
  mainFindings: string[];
  importantDetails: string;
  keyTakeaways: string[];
  references: { documentId: string; documentTitle: string; pageNumber: number }[];
}

export interface QuizQuestion {
  id: string;
  pageNumber: number;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface QuizSession {
  id: string;
  documentId: string;
  documentTitle: string;
  difficulty: 'Basic' | 'Medium' | 'Hard';
  questionType: 'Multiple choice' | 'True / False' | 'Mixed';
  questions: QuizQuestion[];
  answers: Record<string, number>;
  submitted: boolean;
  createdAt: string;
}

export interface FlashcardItem {
  id: string;
  front: string;
  back: string;
  pageNumber: number;
  status: 'unseen' | 'known' | 'revision';
}

export interface FlashcardDeck {
  id: string;
  title: string;
  documentId: string;
  documentTitle: string;
  cards: FlashcardItem[];
  createdAt: string;
}

export interface ComparisonResult {
  id: string;
  docAId: string;
  docBId: string;
  docATitle: string;
  docBTitle: string;
  overview: string;
  similarities: string[];
  keyChanges: string[];
  findings: {
    metric: string;
    valueA: string;
    valueB: string;
    delta: string;
    trend: 'positive' | 'warning' | 'neutral';
  }[];
  references: { documentId: string; documentTitle: string; pageNumber: number }[];
}

export interface ToolOutputRecord {
  id: string;
  type: 'Summary' | 'Quiz' | 'Flashcards' | 'Comparison';
  title: string;
  timestampLabel: string;
  href: string;
}

export interface ActivityItem {
  id: string;
  icon: 'summarize' | 'forum' | 'quiz' | 'upload_file' | 'style' | 'compare_arrows';
  description: string;
  badgeText?: string;
  badgeVariant?: 'citation' | 'numeric';
  timeLabel: string;
  href: string;
}

export interface AISettings {
  provider: string;
  defaultModel: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';
  responseStyle: 'Structured & concise' | 'Detailed analytical' | 'Executive brief';
  defaultContext: 'Current workspace' | 'Active document only' | 'Entire knowledge library';
  inlinePageCitations: boolean;
  autoHighlightPassages: boolean;
  strictSourceGrounding: boolean;
}

export interface AccountSettings {
  fullName: string;
  email: string;
  planName: string;
  theme: 'Botanical & Parchment' | 'High-contrast Parchment';
  indexingAlerts: boolean;
  studyReminders: boolean;
  keepDocumentsPrivate: boolean;
}

export interface UsageMetrics {
  totalQuestionsAsked: number;
  totalQuestionsDelta: string;
  documentsUploaded: number;
  pagesIndexed: number;
  storageMb?: number;
  aiToolRuns: number;
  summariesCount: number;
  quizzesCount: number;
  inputTokens?: number;
  outputTokens?: number;
  dailyQuestions: { day: string; count: number }[];
  byWorkspace?: {
    workspaceId: string;
    name: string;
    storageMb: number;
    documentCount: number;
  }[];
}
