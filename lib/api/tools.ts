import { apiFetch } from './client';

export interface ApiSummaryResponse {
  documentId: string;
  fileName: string;
  summary: string;
  summaryUpdatedAt: string | null;
  cached: boolean;
}

export type QuizDifficulty = 'Basic' | 'Medium' | 'Hard';
export type QuizQuestionType = 'MCQ' | 'TRUE_FALSE' | 'MIXED';

export interface ApiQuizQuestion {
  id: string;
  position: number;
  type: 'MCQ' | 'TRUE_FALSE';
  question: string;
  options: string[];
  locator: string;
}

export interface ApiQuiz {
  id: string;
  documentId: string;
  documentTitle?: string;
  title: string;
  difficulty: QuizDifficulty | string;
  createdAt: string;
  questions: ApiQuizQuestion[];
}

export interface ApiQuizAttemptResult {
  questionId: string;
  position: number;
  correct: boolean;
  selectedAnswer: string;
  correctAnswer: string;
  explanation: string;
  locator: string;
}

export interface ApiQuizAttemptResponse {
  attemptId: string;
  score: number;
  total: number;
  results: ApiQuizAttemptResult[];
}

export async function generateDocumentSummary(
  documentId: string,
  refresh = false
) {
  return apiFetch<ApiSummaryResponse>(
    `/api/documents/${encodeURIComponent(documentId)}/summary`,
    {
      method: 'POST',
      body: JSON.stringify({ refresh }),
    }
  );
}

export async function createDocumentQuiz(
  documentId: string,
  params: {
    count: number;
    difficulty: QuizDifficulty;
    questionType: QuizQuestionType;
  }
) {
  return apiFetch<{ quiz: ApiQuiz }>(
    `/api/documents/${encodeURIComponent(documentId)}/quizzes`,
    {
      method: 'POST',
      body: JSON.stringify(params),
    }
  );
}

export async function getQuiz(quizId: string) {
  return apiFetch<{ quiz: ApiQuiz }>(`/api/quizzes/${encodeURIComponent(quizId)}`);
}

export async function submitQuizAttempt(
  quizId: string,
  answers: Array<{ questionId: string; answer: string }>
) {
  return apiFetch<ApiQuizAttemptResponse>(
    `/api/quizzes/${encodeURIComponent(quizId)}/attempts`,
    {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }
  );
}

