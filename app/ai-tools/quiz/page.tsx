'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { HelpCircle } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { AiUnavailable } from '@/components/AiUnavailable';
import { useKnowSpace } from '@/components/KnowSpaceProvider';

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

  const indexedDocs = documents.filter(
    (d) => d.status === 'READY' || d.status === 'Indexed'
  );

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

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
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
          <AiUnavailable />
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
