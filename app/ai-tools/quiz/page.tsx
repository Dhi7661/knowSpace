'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, HelpCircle, RotateCcw, XCircle } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useKnowSpace } from '@/components/KnowSpaceProvider';
import { QuizSession } from '@/lib/types';

function QuizGeneratorInner() {
  const searchParams = useSearchParams();
  const preselectedDocId = searchParams.get('docId');

  const {
    documents,
    aiSettings,
    quizSession,
    setQuizSession,
    updateQuizAnswer,
    submitQuiz,
    resetQuizAnswers,
    recordToolRun,
  } = useKnowSpace();

  const indexedDocs = documents.filter((d) => d.status === 'Indexed');

  const [documentId, setDocumentId] = useState(
    preselectedDocId || quizSession.documentId || indexedDocs[0]?.id || 'doc-ml-fundamentals'
  );
  const [questionCount, setQuestionCount] = useState<5 | 10 | 15>(5);
  const [difficulty, setDifficulty] = useState<'Basic' | 'Medium' | 'Hard'>('Medium');
  const [questionType, setQuestionType] = useState<
    'Multiple choice' | 'True / False' | 'Mixed'
  >('Multiple choice');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const answeredCount = Object.keys(quizSession.answers).length;
  const totalQuestions = quizSession.questions.length;

  const scoreCount = useMemo(() => {
    return quizSession.questions.reduce((acc, q) => {
      return quizSession.answers[q.id] === q.correctIndex ? acc + 1 : acc;
    }, 0);
  }, [quizSession.questions, quizSession.answers]);

  const scorePercent =
    totalQuestions > 0 ? Math.round((scoreCount / totalQuestions) * 100) : 0;

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const doc = documents.find((d) => d.id === documentId);
    if (!doc || isGenerating) return;

    setError(null);
    setIsGenerating(true);

    try {
      const res = await fetch('/api/ai/quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          document: doc,
          count: questionCount,
          difficulty,
          questionType,
          model: aiSettings.defaultModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create quiz.');
      }

      const questions = Array.isArray(data.questions)
        ? data.questions.map(
            (
              q: {
                pageNumber: number;
                question: string;
                options: string[];
                correctIndex: number;
                explanation: string;
              },
              idx: number
            ) => ({
              id: `q-${Date.now()}-${idx}`,
              pageNumber: Math.min(Math.max(1, Number(q.pageNumber) || 1), doc.pageCount),
              question: q.question,
              options: q.options || ['True', 'False'],
              correctIndex: Number(q.correctIndex) || 0,
              explanation: q.explanation || '',
            })
          )
        : [];

      const session: QuizSession = {
        id: `quiz-${Date.now()}`,
        documentId: doc.id,
        documentTitle: doc.title,
        difficulty,
        questionType,
        questions,
        answers: {},
        submitted: false,
        createdAt: 'Just now',
      };
      setQuizSession(session);
      recordToolRun(
        'Quiz',
        `${doc.title} — ${questions.length} questions`,
        '/ai-tools/quiz',
        `Created a ${difficulty.toLowerCase()} quiz from ${doc.title}.`,
        `${questions.length} questions`,
        'numeric'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate quiz.');
    } finally {
      setIsGenerating(false);
    }
  };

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
          Create interactive comprehension assessments grounded in specific document pages.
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
            <select
              value={documentId}
              onChange={(e) => setDocumentId(e.target.value)}
              className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
            >
              {indexedDocs.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.title}
                </option>
              ))}
            </select>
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
              value={questionType}
              onChange={(e) =>
                setQuestionType(
                  e.target.value as 'Multiple choice' | 'True / False' | 'Mixed'
                )
              }
              className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
            >
              <option value="Multiple choice">Multiple choice</option>
              <option value="True / False">True / False</option>
              <option value="Mixed">Mixed</option>
            </select>
          </label>

          {error && (
            <div className="p-3 rounded bg-error-container text-xs text-on-error-container">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isGenerating}
            className="h-10 px-4 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-hover disabled:opacity-50 inline-flex items-center justify-center gap-2"
          >
            <HelpCircle className="w-4 h-4" />
            <span>{isGenerating ? 'Generating quiz...' : 'Create quiz'}</span>
          </button>
        </form>

        {/* Active Quiz Stage (8 cols) */}
        <section className="lg:col-span-8 flex flex-col gap-4">
          {/* Quiz Header & Score Strip */}
          <div className="bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-headline text-base font-semibold text-on-surface">
                  {quizSession.documentTitle}
                </h2>
                <p className="font-mono text-xs text-on-surface-variant tabular-nums">
                  {quizSession.difficulty} · {quizSession.questionType} · {totalQuestions}{' '}
                  questions
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetQuizAnswers}
                  className="h-8 px-3 rounded border border-outline-variant bg-surface text-xs font-medium text-on-surface hover:bg-moss-tint inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retake</span>
                </button>
                {!quizSession.submitted && (
                  <button
                    type="button"
                    disabled={answeredCount === 0}
                    onClick={submitQuiz}
                    className="h-8 px-4 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-hover disabled:opacity-50"
                  >
                    Submit quiz ({answeredCount}/{totalQuestions})
                  </button>
                )}
              </div>
            </div>

            {quizSession.submitted && (
              <div className="p-4 rounded bg-moss-tint border border-outline-variant flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-on-surface">
                    Quiz score: {scoreCount} / {totalQuestions} ({scorePercent}%)
                  </span>
                  <span className="font-mono text-xs text-primary font-medium">
                    {scorePercent >= 70 ? 'Strong mastery' : 'Review flagged pages'}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-surface overflow-hidden">
                  <div
                    className="h-full bg-primary rounded-full transition-all"
                    style={{ width: `${scorePercent}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Questions List */}
          <div className="flex flex-col gap-4">
            {quizSession.questions.map((q, qIdx) => {
              const selectedIdx = quizSession.answers[q.id];
              const isCorrect = selectedIdx === q.correctIndex;
              return (
                <div
                  key={q.id}
                  className="bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-3.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-title text-sm font-semibold text-on-surface text-pretty">
                      <span className="font-mono text-primary mr-2">Q{qIdx + 1}.</span>
                      {q.question}
                    </h3>
                    <Link
                      href={`/documents/${quizSession.documentId}?page=${q.pageNumber}`}
                      className="px-2 py-0.5 rounded-sm bg-accent-tint border border-aged-brass font-mono text-[11px] text-on-surface hover:bg-moss-tint shrink-0"
                    >
                      p. {q.pageNumber}
                    </Link>
                  </div>

                  <div className="flex flex-col gap-2">
                    {q.options.map((opt, oIdx) => {
                      const isSelected = selectedIdx === oIdx;
                      const isAnswer = q.correctIndex === oIdx;
                      let optionStyle =
                        'border-outline-variant bg-surface hover:bg-moss-tint text-on-surface';

                      if (!quizSession.submitted && isSelected) {
                        optionStyle = 'border-primary bg-moss-selected text-on-surface';
                      } else if (quizSession.submitted) {
                        if (isAnswer) {
                          optionStyle =
                            'border-success bg-success-container text-on-success-container';
                        } else if (isSelected && !isAnswer) {
                          optionStyle =
                            'border-error bg-error-container text-on-error-container';
                        }
                      }

                      return (
                        <button
                          key={oIdx}
                          type="button"
                          disabled={quizSession.submitted}
                          onClick={() => updateQuizAnswer(q.id, oIdx)}
                          className={`p-3 rounded border text-left text-xs sm:text-[13px] flex items-center justify-between gap-3 transition-colors ${optionStyle}`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="font-mono text-[11px] w-5 h-5 rounded-full border border-current flex items-center justify-center shrink-0">
                              {String.fromCharCode(65 + oIdx)}
                            </span>
                            <span>{opt}</span>
                          </div>
                          {quizSession.submitted && isAnswer && (
                            <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                          )}
                          {quizSession.submitted && isSelected && !isAnswer && (
                            <XCircle className="w-4 h-4 text-error shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {quizSession.submitted && (
                    <div
                      className={`p-3 rounded text-xs ${
                        isCorrect
                          ? 'bg-moss-tint text-on-surface'
                          : 'bg-accent-tint text-on-surface'
                      }`}
                    >
                      <span className="font-semibold mr-1">Explanation:</span>
                      {q.explanation}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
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
