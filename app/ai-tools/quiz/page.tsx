'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  CheckCircle2,
  HelpCircle,
  Loader2,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useKnowSpace } from '@/components/KnowSpaceProvider';
import {
  ApiQuiz,
  ApiQuizAttemptResponse,
  createDocumentQuiz,
  QuizDifficulty,
  QuizQuestionType,
  submitQuizAttempt,
} from '@/lib/api/tools';

function extractPageFromLocator(locator: string): number {
  const match = locator.match(/Page\s+(\d+)/i);
  return match ? Number.parseInt(match[1], 10) : 1;
}

function QuizGeneratorInner() {
  const searchParams = useSearchParams();
  const preselectedDocId = searchParams.get('docId');

  const {
    documents,
    documentsLoading,
    recordToolRun,
    showToast,
  } = useKnowSpace();

  const indexedDocs = useMemo(
    () =>
      documents.filter(
        (d) => d.status === 'READY' || d.status === 'Indexed'
      ),
    [documents]
  );

  const [docIdOverride, setDocIdOverride] = useState<string | null>(null);
  const documentId = useMemo(() => {
    if (docIdOverride && indexedDocs.some((d) => d.id === docIdOverride)) {
      return docIdOverride;
    }
    if (preselectedDocId && indexedDocs.some((d) => d.id === preselectedDocId)) {
      return preselectedDocId;
    }
    return indexedDocs[0]?.id || '';
  }, [docIdOverride, preselectedDocId, indexedDocs]);

  const [questionCount, setQuestionCount] = useState<5 | 10 | 15>(5);
  const [difficulty, setDifficulty] = useState<QuizDifficulty>('Medium');
  const [questionTypeLabel, setQuestionTypeLabel] = useState<
    'Mixed' | 'Multiple choice' | 'True / False'
  >('Mixed');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeQuiz, setActiveQuiz] = useState<ApiQuiz | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [attemptResult, setAttemptResult] = useState<ApiQuizAttemptResponse | null>(
    null
  );

  const mappedQuestionType: QuizQuestionType =
    questionTypeLabel === 'Multiple choice'
      ? 'MCQ'
      : questionTypeLabel === 'True / False'
        ? 'TRUE_FALSE'
        : 'MIXED';

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!documentId || isGenerating) return;
    setError(null);
    setIsGenerating(true);
    try {
      const data = await createDocumentQuiz(documentId, {
        count: questionCount,
        difficulty,
        questionType: mappedQuestionType,
      });
      setActiveQuiz(data.quiz);
      setAnswers({});
      setAttemptResult(null);
      recordToolRun(
        'Quiz',
        data.quiz.title,
        `/ai-tools/quiz?docId=${documentId}`,
        `Generated ${data.quiz.questions.length} ${difficulty} questions`,
        `${data.quiz.questions.length} Qs`,
        'numeric'
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Quiz generation failed. Please try again.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSubmitAttempt = async () => {
    if (!activeQuiz || isSubmitting) return;
    setError(null);
    setIsSubmitting(true);
    try {
      const payload = activeQuiz.questions.map((q) => ({
        questionId: q.id,
        answer: answers[q.id] ?? '',
      }));
      const res = await submitQuizAttempt(activeQuiz.id, payload);
      setAttemptResult(res);
      showToast(`Quiz scored: ${res.score} / ${res.total}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to grade quiz.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRetake = () => {
    setAnswers({});
    setAttemptResult(null);
  };

  const answeredCount = activeQuiz
    ? activeQuiz.questions.filter((q) => Boolean(answers[q.id])).length
    : 0;
  const totalQuestions = activeQuiz?.questions.length ?? 0;
  const scorePercent =
    attemptResult && attemptResult.total > 0
      ? Math.round((attemptResult.score / attemptResult.total) * 100)
      : 0;

  return (
    <AppShell
      breadcrumbs={[
        { label: 'AI Tools', href: '/ai-tools' },
        { label: 'Quiz Generator' },
      ]}
    >
      <section className="pb-4 border-b border-outline-variant">
        <h1 className="font-headline text-xl font-semibold text-on-surface tracking-tight">
          Quiz Generator
        </h1>
        <p className="text-sm text-on-surface-variant">
          Create interactive comprehension assessments graded on the server with source-backed explanations.
        </p>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Configuration Panel (4 cols) */}
        <form
          onSubmit={handleGenerate}
          className="lg:col-span-4 bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-5"
        >
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-on-surface uppercase tracking-wide">
              Source document
            </span>
            {documentsLoading && indexedDocs.length === 0 ? (
              <span className="text-xs text-on-surface-variant py-2">Loading documents...</span>
            ) : indexedDocs.length === 0 ? (
              <div className="p-3 rounded border border-outline-variant bg-surface text-xs text-on-surface-variant flex flex-col gap-2">
                <span>No READY documents available yet.</span>
                <Link href="/documents" className="text-primary font-medium hover:underline">
                  Upload or check documents
                </Link>
              </div>
            ) : (
              <select
                value={documentId}
                onChange={(e) => setDocIdOverride(e.target.value)}
                className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
              >
                {indexedDocs.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.title}
                  </option>
                ))}
              </select>
            )}
          </label>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-on-surface uppercase tracking-wide">
              Number of questions
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {([5, 10, 15] as const).map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setQuestionCount(cnt)}
                  className={`py-2 rounded font-mono text-xs font-medium border transition-colors ${
                    questionCount === cnt
                      ? 'bg-primary text-on-primary border-primary'
                      : 'bg-surface border-outline-variant text-on-surface hover:bg-moss-tint'
                  }`}
                >
                  {cnt}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-on-surface uppercase tracking-wide">
              Difficulty
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['Basic', 'Medium', 'Hard'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setDifficulty(lvl)}
                  className={`py-2 rounded text-xs font-medium border transition-colors ${
                    difficulty === lvl
                      ? 'bg-primary text-on-primary border-primary'
                      : 'bg-surface border-outline-variant text-on-surface hover:bg-moss-tint'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-on-surface uppercase tracking-wide">
              Question type
            </span>
            <select
              value={questionTypeLabel}
              onChange={(e) =>
                setQuestionTypeLabel(
                  e.target.value as 'Mixed' | 'Multiple choice' | 'True / False'
                )
              }
              className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
            >
              <option value="Mixed">Mixed (MCQ + True/False)</option>
              <option value="Multiple choice">Multiple choice</option>
              <option value="True / False">True / False</option>
            </select>
          </label>

          {error && (
            <div className="p-3 rounded bg-error-container text-xs text-on-error-container">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={!documentId || isGenerating}
            className="h-10 px-4 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-hover disabled:opacity-50 inline-flex items-center justify-center gap-2"
          >
            {isGenerating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <HelpCircle className="w-4 h-4" />
            )}
            <span>{isGenerating ? 'Generating quiz...' : 'Create quiz'}</span>
          </button>
        </form>

        {/* Active Quiz Stage (8 cols) */}
        <section className="lg:col-span-8 flex flex-col gap-4">
          {isGenerating ? (
            <div className="bg-surface-container border border-outline-variant rounded-md p-8 flex items-center justify-center gap-2 text-sm text-on-surface-variant">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Building questions and verifying source locators...</span>
            </div>
          ) : !activeQuiz ? (
            <div className="bg-surface-container border border-outline-variant rounded-md p-8 text-center flex flex-col items-center gap-2">
              <HelpCircle className="w-6 h-6 text-primary" />
              <h2 className="font-headline text-base font-semibold text-on-surface">
                Ready to practice
              </h2>
              <p className="text-xs text-on-surface-variant max-w-md">
                Choose a READY document, question count, and difficulty on the left to generate a grounded quiz. Answers are graded on the server after you submit.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {/* Quiz Header / Score Banner */}
              <div className="bg-surface-container border border-outline-variant rounded-md p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-headline text-base font-semibold text-on-surface">
                    {activeQuiz.title}
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    {attemptResult
                      ? `Scored ${attemptResult.score} of ${attemptResult.total} (${scorePercent}%)`
                      : `${answeredCount} of ${totalQuestions} answered`}
                  </p>
                </div>

                {attemptResult ? (
                  <button
                    type="button"
                    onClick={handleRetake}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded border border-outline-variant bg-surface text-xs font-medium text-on-surface hover:bg-moss-tint"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Retake quiz</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={answeredCount < totalQuestions || isSubmitting}
                    onClick={() => void handleSubmitAttempt()}
                    className="h-9 px-4 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-hover disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Submit answers</span>
                  </button>
                )}
              </div>

              {/* Questions List */}
              {activeQuiz.questions.map((q) => {
                const selected = answers[q.id] ?? '';
                const result = attemptResult?.results.find(
                  (r) => r.questionId === q.id
                );

                return (
                  <article
                    key={q.id}
                    className="bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-sm font-medium text-on-surface leading-snug">
                        <span className="font-mono text-xs text-on-surface-variant mr-2">
                          Q{q.position}.
                        </span>
                        {q.question}
                      </h3>
                      <span className="px-2 py-0.5 rounded bg-surface border border-outline-variant font-mono text-[10px] text-on-surface-variant shrink-0">
                        {q.type === 'MCQ' ? 'MCQ' : 'True / False'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2">
                      {q.options.map((opt) => {
                        const isSelected = selected === opt;
                        const isCorrectOpt = result?.correctAnswer === opt;
                        const isWrongSelected =
                          Boolean(result) && isSelected && !result?.correct;

                        let optClass =
                          'bg-surface border-outline-variant text-on-surface hover:bg-moss-tint';
                        if (result) {
                          if (isCorrectOpt) {
                            optClass =
                              'bg-moss-selected border-primary text-on-surface font-medium';
                          } else if (isWrongSelected) {
                            optClass =
                              'bg-error-container border-error text-on-error-container';
                          } else {
                            optClass =
                              'bg-surface border-outline-variant text-on-surface-variant opacity-80';
                          }
                        } else if (isSelected) {
                          optClass =
                            'bg-moss-selected border-primary text-on-surface font-medium';
                        }

                        return (
                          <button
                            key={opt}
                            type="button"
                            disabled={Boolean(result)}
                            onClick={() =>
                              setAnswers((prev) => ({ ...prev, [q.id]: opt }))
                            }
                            className={`px-3.5 py-2.5 rounded border text-left text-xs transition-colors flex items-center justify-between gap-2 ${optClass}`}
                          >
                            <span>{opt}</span>
                            {result && isCorrectOpt && (
                              <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
                            )}
                            {result && isWrongSelected && (
                              <XCircle className="w-4 h-4 text-error shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {result && (
                      <div className="p-3 rounded bg-accent-tint border border-aged-brass flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-on-surface">
                            {result.correct ? 'Correct' : `Correct answer: ${result.correctAnswer}`}
                          </span>
                          <Link
                            href={`/documents/${activeQuiz.documentId}?page=${extractPageFromLocator(result.locator)}`}
                            className="font-mono text-[11px] text-primary hover:underline"
                          >
                            Source: {result.locator}
                          </Link>
                        </div>
                        <p className="text-xs text-on-surface-variant">
                          {result.explanation}
                        </p>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}

export default function QuizGeneratorPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-on-surface-variant">Loading quiz generator...</div>}>
      <QuizGeneratorInner />
    </Suspense>
  );
}
