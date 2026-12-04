import { TextGenerationClient } from '../../ai/chat';
import {
  buildQuizPrompt,
  buildQuizRetryPrompt,
  buildReduceSummaryPrompt,
  buildSummaryPrompt,
  QuizDifficulty,
  QuizQuestionTypeOption,
} from '../../ai/prompts/tools';
import { AppError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { validateGeneratedQuizJson } from './schema';

const MAX_SUMMARY_GROUP_CHARS = 20_000;
const MAX_QUIZ_CONTEXT_CHARS = 24_000;

export function groupChunksForSummary(
  chunks: Array<{ locator: string; content: string }>,
  maxChars = MAX_SUMMARY_GROUP_CHARS
): string[] {
  const groups: string[] = [];
  let current = '';

  for (const chunk of chunks) {
    const entry = `[${chunk.locator}]\n${chunk.content}`;
    if (current.length > 0 && current.length + 2 + entry.length > maxChars) {
      groups.push(current);
      current = entry;
    } else {
      current = current ? `${current}\n\n${entry}` : entry;
    }
  }

  if (current.length > 0) {
    groups.push(current);
  }

  return groups;
}

export function selectQuizExcerpts(
  chunks: Array<{ locator: string; content: string }>,
  maxChars = MAX_QUIZ_CONTEXT_CHARS
): Array<{ locator: string; content: string }> {
  if (chunks.length === 0) return [];
  const selected: Array<{ locator: string; content: string }> = [];
  let totalChars = 0;

  // Sample evenly across the document so questions cover early, middle, and late sections.
  const avgChunkChars = Math.max(
    1,
    Math.round(
      chunks.reduce((sum, c) => sum + c.content.length, 0) / chunks.length
    )
  );
  const maxChunks = Math.max(1, Math.floor(maxChars / avgChunkChars));
  const step = Math.max(1, Math.floor(chunks.length / maxChunks));

  for (let i = 0; i < chunks.length; i += step) {
    const chunk = chunks[i];
    if (totalChars > 0 && totalChars + chunk.content.length > maxChars) {
      break;
    }
    selected.push(chunk);
    totalChars += chunk.content.length;
  }

  return selected.length > 0 ? selected : [chunks[0]];
}

export async function generateDocumentSummary(params: {
  userId: string;
  documentId: string;
  refresh: boolean;
  textClient: TextGenerationClient;
}) {
  const doc = await prisma.document.findFirst({
    where: {
      id: params.documentId,
      workspace: { userId: params.userId },
    },
    select: {
      id: true,
      originalFileName: true,
      status: true,
      summary: true,
      summaryUpdatedAt: true,
    },
  });

  if (!doc) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found.');
  }

  if (doc.status !== 'READY') {
    throw new AppError(
      409,
      'CONFLICT',
      'Document must finish indexing (READY) before generating a summary.'
    );
  }

  if (doc.summary && !params.refresh) {
    return {
      documentId: doc.id,
      fileName: doc.originalFileName,
      summary: doc.summary,
      summaryUpdatedAt: doc.summaryUpdatedAt,
      cached: true,
    };
  }

  const chunks = await prisma.documentChunk.findMany({
    where: { documentId: doc.id },
    orderBy: { chunkIndex: 'asc' },
    select: { locator: true, content: true },
  });

  if (chunks.length === 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'No indexed passages found for this document.'
    );
  }

  const groups = groupChunksForSummary(chunks);
  let finalSummary = '';

  if (groups.length === 1) {
    const res = await params.textClient.generateText({
      userMessage: buildSummaryPrompt(groups[0]),
    });
    finalSummary = res.text.trim();
  } else {
    const groupSummaries: string[] = [];
    for (const group of groups) {
      const partial = await params.textClient.generateText({
        userMessage: buildSummaryPrompt(group),
      });
      if (partial.text.trim()) {
        groupSummaries.push(partial.text.trim());
      }
    }
    const reduced = await params.textClient.generateText({
      userMessage: buildReduceSummaryPrompt(groupSummaries),
    });
    finalSummary = reduced.text.trim();
  }

  if (!finalSummary) {
    throw new AppError(
      502,
      'AI_UNAVAILABLE',
      'Summary generation failed. Please try again.'
    );
  }

  const now = new Date();
  await prisma.document.update({
    where: { id: doc.id },
    data: {
      summary: finalSummary,
      summaryUpdatedAt: now,
    },
  });

  return {
    documentId: doc.id,
    fileName: doc.originalFileName,
    summary: finalSummary,
    summaryUpdatedAt: now,
    cached: false,
  };
}

function toPublicQuizDto(quiz: {
  id: string;
  documentId: string;
  title: string;
  difficulty: string;
  createdAt: Date;
  document?: { originalFileName: string };
  questions: Array<{
    id: string;
    position: number;
    type: string;
    question: string;
    options: unknown;
    locator: string;
  }>;
}) {
  return {
    id: quiz.id,
    documentId: quiz.documentId,
    documentTitle: quiz.document?.originalFileName,
    title: quiz.title,
    difficulty: quiz.difficulty,
    createdAt: quiz.createdAt,
    questions: quiz.questions.map((q) => ({
      id: q.id,
      position: q.position,
      type: q.type as 'MCQ' | 'TRUE_FALSE',
      question: q.question,
      options: Array.isArray(q.options) ? (q.options as string[]) : ['True', 'False'],
      locator: q.locator,
    })),
  };
}

export async function generateDocumentQuiz(params: {
  userId: string;
  documentId: string;
  count: number;
  difficulty: QuizDifficulty;
  questionType: QuizQuestionTypeOption;
  textClient: TextGenerationClient;
}) {
  const doc = await prisma.document.findFirst({
    where: {
      id: params.documentId,
      workspace: { userId: params.userId },
    },
    select: {
      id: true,
      originalFileName: true,
      status: true,
    },
  });

  if (!doc) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found.');
  }

  if (doc.status !== 'READY') {
    throw new AppError(
      409,
      'CONFLICT',
      'Document must finish indexing (READY) before creating a quiz.'
    );
  }

  const chunks = await prisma.documentChunk.findMany({
    where: { documentId: doc.id },
    orderBy: { chunkIndex: 'asc' },
    select: { locator: true, content: true },
  });

  if (chunks.length === 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'No indexed passages found for this document.'
    );
  }

  const excerpts = selectQuizExcerpts(chunks);
  const allowedLocators = new Set(
    excerpts.map((e) => e.locator.replace(/["<>]/g, ' ').trim())
  );

  const basePrompt = buildQuizPrompt({
    count: params.count,
    difficulty: params.difficulty,
    questionType: params.questionType,
    excerpts,
  });

  let validatedQuestions;
  try {
    const first = await params.textClient.generateText({
      userMessage: basePrompt,
      jsonMode: true,
    });
    validatedQuestions = validateGeneratedQuizJson(first.text, allowedLocators);
  } catch (firstErr) {
    const errMsg =
      firstErr instanceof Error ? firstErr.message : 'Validation failed';
    try {
      const retry = await params.textClient.generateText({
        userMessage: buildQuizRetryPrompt(basePrompt, errMsg),
        jsonMode: true,
      });
      validatedQuestions = validateGeneratedQuizJson(retry.text, allowedLocators);
    } catch {
      throw new AppError(
        502,
        'AI_UNAVAILABLE',
        'Quiz generation failed. Please try again.'
      );
    }
  }

  const created = await prisma.quiz.create({
    data: {
      documentId: doc.id,
      title: `${doc.originalFileName} — ${params.difficulty} Quiz`,
      difficulty: params.difficulty,
      questions: {
        create: validatedQuestions.map((q, idx) => ({
          position: idx + 1,
          type: q.type,
          question: q.question,
          options: q.options,
          answer: q.answer,
          explanation: q.explanation,
          locator: q.locator,
        })),
      },
    },
    include: {
      document: {
        select: { originalFileName: true },
      },
      questions: {
        orderBy: { position: 'asc' },
        select: {
          id: true,
          position: true,
          type: true,
          question: true,
          options: true,
          locator: true,
        },
      },
    },
  });

  return toPublicQuizDto(created);
}

export async function getQuizById(quizId: string) {
  const quiz = await prisma.quiz.findUnique({
    where: { id: quizId },
    include: {
      document: {
        select: { originalFileName: true },
      },
      questions: {
        orderBy: { position: 'asc' },
        select: {
          id: true,
          position: true,
          type: true,
          question: true,
          options: true,
          locator: true,
        },
      },
    },
  });

  if (!quiz) {
    throw new AppError(404, 'NOT_FOUND', 'Quiz not found.');
  }

  return toPublicQuizDto(quiz);
}

export async function submitQuizAttempt(params: {
  quizId: string;
  answers: Array<{ questionId: string; answer: string }>;
}) {
  const quiz = await prisma.quiz.findUnique({
    where: { id: params.quizId },
    include: {
      questions: {
        orderBy: { position: 'asc' },
      },
    },
  });

  if (!quiz) {
    throw new AppError(404, 'NOT_FOUND', 'Quiz not found.');
  }

  const submittedMap = new Map<string, string>();
  for (const item of params.answers) {
    submittedMap.set(item.questionId, item.answer.trim());
  }

  let score = 0;
  const results = quiz.questions.map((q) => {
    const selectedAnswer = submittedMap.get(q.id) ?? '';
    const isCorrect =
      selectedAnswer.localeCompare(q.answer.trim(), undefined, {
        sensitivity: 'base',
      }) === 0;
    if (isCorrect) {
      score += 1;
    }
    return {
      questionId: q.id,
      position: q.position,
      correct: isCorrect,
      selectedAnswer,
      correctAnswer: q.answer,
      explanation: q.explanation,
      locator: q.locator,
    };
  });

  const total = quiz.questions.length;
  const attempt = await prisma.quizAttempt.create({
    data: {
      quizId: quiz.id,
      score,
      total,
    },
  });

  return {
    attemptId: attempt.id,
    score,
    total,
    results,
  };
}
