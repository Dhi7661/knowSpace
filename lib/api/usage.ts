import { apiFetch } from './client';

export interface ApiUsageSummary {
  totalQuestionsAsked: number;
  totalQuestionsDelta: string;
  documentsUploaded: number;
  pagesIndexed: number;
  storageMb: number;
  aiToolRuns: number;
  summariesCount: number;
  quizzesCount: number;
  inputTokens: number;
  outputTokens: number;
  dailyQuestions: { day: string; date: string; count: number }[];
  byWorkspace: {
    workspaceId: string;
    name: string;
    storageMb: number;
    documentCount: number;
  }[];
}

export async function getUsageSummary() {
  return apiFetch<{ usage: ApiUsageSummary }>('/api/usage');
}

