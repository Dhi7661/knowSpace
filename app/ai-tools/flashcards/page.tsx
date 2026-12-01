'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Layers,
  RefreshCw,
  RotateCw,
} from 'lucide-react';
import { motion } from 'motion/react';
import { AppShell } from '@/components/AppShell';
import { useKnowSpace } from '@/components/KnowSpaceProvider';
import { FlashcardDeck } from '@/lib/types';

export default function FlashcardsPage() {
  const {
    documents,
    aiSettings,
    flashcardDecks,
    addFlashcardDeck,
    updateFlashcardStatus,
    recordToolRun,
  } = useKnowSpace();

  const indexedDocs = documents.filter((d) => d.status === 'Indexed');

  const [selectedDeckId, setSelectedDeckId] = useState(
    flashcardDecks[0]?.id || 'deck-attention'
  );
  const [documentId, setDocumentId] = useState(indexedDocs[0]?.id || 'doc-ml-fundamentals');
  const [deckTitle, setDeckTitle] = useState('');
  const [cardCount, setCardCount] = useState<5 | 12 | 20>(5);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [cardIndex, setCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [revisionOnly, setRevisionOnly] = useState(false);

  const activeDeck = useMemo(
    () => flashcardDecks.find((d) => d.id === selectedDeckId) || flashcardDecks[0],
    [flashcardDecks, selectedDeckId]
  );

  const visibleCards = useMemo(() => {
    if (!activeDeck) return [];
    if (!revisionOnly) return activeDeck.cards;
    const rev = activeDeck.cards.filter((c) => c.status === 'revision');
    return rev.length > 0 ? rev : activeDeck.cards;
  }, [activeDeck, revisionOnly]);

  const safeIndex = Math.min(cardIndex, Math.max(0, visibleCards.length - 1));
  const currentCard = visibleCards[safeIndex];

  const knownCount =
    activeDeck?.cards.filter((c) => c.status === 'known').length || 0;
  const revisionCount =
    activeDeck?.cards.filter((c) => c.status === 'revision').length || 0;

  const handleGenerateDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    const doc = documents.find((d) => d.id === documentId);
    if (!doc || isGenerating) return;

    setError(null);
    setIsGenerating(true);

    try {
      const titleToUse = deckTitle.trim() || `${doc.title.replace(/\.[^.]+$/, '')} Deck`;
      const res = await fetch('/api/ai/flashcards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          document: doc,
          deckTitle: titleToUse,
          count: cardCount,
          model: aiSettings.defaultModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate flashcards.');
      }

      const newDeck: FlashcardDeck = {
        id: `deck-${Date.now()}`,
        title: titleToUse,
        documentId: doc.id,
        documentTitle: doc.title,
        createdAt: 'Just now',
        cards: Array.isArray(data.cards)
          ? data.cards.map(
              (c: { front: string; back: string; pageNumber: number }, idx: number) => ({
                id: `fc-${Date.now()}-${idx}`,
                front: c.front,
                back: c.back,
                pageNumber: Math.min(Math.max(1, Number(c.pageNumber) || 1), doc.pageCount),
                status: 'unseen',
              })
            )
          : [],
      };
      addFlashcardDeck(newDeck);
      setSelectedDeckId(newDeck.id);
      setCardIndex(0);
      setIsFlipped(false);
      setDeckTitle('');
      recordToolRun(
        'Flashcards',
        `${newDeck.title} — ${newDeck.cards.length} cards`,
        '/ai-tools/flashcards',
        `Created flashcard deck "${newDeck.title}" from ${doc.title}.`,
        `${newDeck.cards.length} cards`,
        'numeric'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate flashcard deck.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleMark = (status: 'known' | 'revision') => {
    if (!activeDeck || !currentCard) return;
    updateFlashcardStatus(activeDeck.id, currentCard.id, status);
    setIsFlipped(false);
    if (safeIndex < visibleCards.length - 1) {
      setCardIndex(safeIndex + 1);
    }
  };

  return (
    <AppShell
      breadcrumbs={[
        { label: 'AI Tools', href: '/ai-tools' },
        { label: 'Flashcards' },
      ]}
    >
      <section className="pb-4 border-b border-outline-variant flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-xl font-semibold text-on-surface tracking-tight">
            Flashcards
          </h1>
          <p className="text-sm text-on-surface-variant">
            Build active-recall study decks anchored to exact document pages.
          </p>
        </div>

        <select
          aria-label="Active flashcard deck"
          value={activeDeck?.id || ''}
          onChange={(e) => {
            setSelectedDeckId(e.target.value);
            setCardIndex(0);
            setIsFlipped(false);
            setRevisionOnly(false);
          }}
          className="h-9 px-3 rounded bg-surface-container border border-outline-variant text-sm text-on-surface"
        >
          {flashcardDecks.map((deck) => (
            <option key={deck.id} value={deck.id}>
              {deck.title} ({deck.cards.length} cards)
            </option>
          ))}
        </select>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Builder Form (4 cols) */}
        <form
          onSubmit={handleGenerateDeck}
          className="lg:col-span-4 bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-4"
        >
          <h2 className="font-headline text-sm font-semibold text-on-surface uppercase tracking-wide">
            Create new deck
          </h2>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface-variant">Source document</span>
            <select
              value={documentId}
              onChange={(e) => setDocumentId(e.target.value)}
              className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface"
            >
              {indexedDocs.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.title}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface-variant">Deck title</span>
            <input
              type="text"
              value={deckTitle}
              onChange={(e) => setDeckTitle(e.target.value)}
              placeholder="e.g. Q4 Enterprise Metrics"
              className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-secondary"
            />
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface-variant">Number of cards</span>
            <div className="grid grid-cols-3 gap-1.5">
              {([5, 12, 20] as const).map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setCardCount(cnt)}
                  className={`py-2 rounded font-mono text-xs font-medium border transition-colors ${
                    cardCount === cnt
                      ? 'bg-primary text-on-primary border-primary'
                      : 'bg-surface border-outline-variant text-on-surface hover:bg-moss-tint'
                  }`}
                >
                  {cnt}
                </button>
              ))}
            </div>
          </div>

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
            <Layers className="w-4 h-4" />
            <span>{isGenerating ? 'Creating flashcards...' : 'Create flashcards'}</span>
          </button>
        </form>

        {/* Focused Learning Stage (8 cols) */}
        <section className="lg:col-span-8 flex flex-col gap-4">
          {activeDeck && currentCard ? (
            <>
              {/* Stage Stats Bar */}
              <div className="bg-surface-container border border-outline-variant rounded-md px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs font-semibold text-on-surface tabular-nums">
                    Card {safeIndex + 1} of {visibleCards.length}
                  </span>
                  <span className="px-2 py-0.5 rounded-sm bg-success-container text-on-success-container font-mono text-[11px] tabular-nums">
                    {knownCount} known
                  </span>
                  <span className="px-2 py-0.5 rounded-sm bg-warning-container text-on-warning-container font-mono text-[11px] tabular-nums">
                    {revisionCount} revision
                  </span>
                </div>

                <button
                  type="button"
                  disabled={revisionCount === 0}
                  onClick={() => {
                    setRevisionOnly((p) => !p);
                    setCardIndex(0);
                    setIsFlipped(false);
                  }}
                  className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors disabled:opacity-40 ${
                    revisionOnly
                      ? 'bg-primary text-on-primary border-primary'
                      : 'bg-surface border-outline-variant text-on-surface hover:bg-moss-tint'
                  }`}
                >
                  {revisionOnly ? 'Showing revision only' : 'Focus revision cards'}
                </button>
              </div>

              {/* Interactive Card Surface */}
              <motion.div
                key={`${currentCard.id}-${isFlipped ? 'back' : 'front'}`}
                initial={{ opacity: 0.7, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                onClick={() => setIsFlipped((p) => !p)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    setIsFlipped((p) => !p);
                  }
                }}
                className={`min-h-[290px] rounded-md border p-6 sm:p-10 flex flex-col justify-between cursor-pointer select-none transition-colors ${
                  isFlipped
                    ? 'bg-accent-tint border-aged-brass'
                    : 'bg-surface-container border-outline-variant hover:border-secondary'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-on-surface-variant">
                    {isFlipped ? 'Answer' : 'Prompt'} · {activeDeck.title}
                  </span>
                  <Link
                    href={`/documents/${activeDeck.documentId}?page=${currentCard.pageNumber}`}
                    onClick={(e) => e.stopPropagation()}
                    className="px-2 py-0.5 rounded-sm bg-surface border border-outline-variant font-mono text-[11px] text-on-surface hover:bg-moss-tint"
                  >
                    p. {currentCard.pageNumber}
                  </Link>
                </div>

                <div className="py-6 flex items-center justify-center text-center">
                  <p className="font-headline text-lg sm:text-xl font-medium text-on-surface text-balance max-w-xl leading-relaxed">
                    {isFlipped ? currentCard.back : currentCard.front}
                  </p>
                </div>

                <div className="flex items-center justify-between text-xs text-on-surface-variant">
                  <span className="capitalize font-mono text-[11px]">
                    Status: {currentCard.status}
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-primary">
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Click card to flip</span>
                  </span>
                </div>
              </motion.div>

              {/* Card Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safeIndex <= 0}
                    onClick={() => {
                      setCardIndex((i) => Math.max(0, i - 1));
                      setIsFlipped(false);
                    }}
                    className="h-9 px-3 rounded border border-outline-variant bg-surface-container text-xs font-medium text-on-surface hover:bg-moss-tint disabled:opacity-40 inline-flex items-center gap-1"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Previous</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsFlipped((p) => !p)}
                    className="h-9 px-3.5 rounded border border-outline-variant bg-surface-container text-xs font-medium text-on-surface hover:bg-moss-tint inline-flex items-center gap-1.5"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Flip card</span>
                  </button>
                  <button
                    type="button"
                    disabled={safeIndex >= visibleCards.length - 1}
                    onClick={() => {
                      setCardIndex((i) => Math.min(visibleCards.length - 1, i + 1));
                      setIsFlipped(false);
                    }}
                    className="h-9 px-3 rounded border border-outline-variant bg-surface-container text-xs font-medium text-on-surface hover:bg-moss-tint disabled:opacity-40 inline-flex items-center gap-1"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleMark('revision')}
                    className="h-9 px-3.5 rounded bg-warning-container text-on-warning-container border border-outline-variant text-xs font-medium hover:opacity-90 inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Need revision</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMark('known')}
                    className="h-9 px-4 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-hover inline-flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Mark as known</span>
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="bg-surface-container border border-outline-variant rounded-md p-8 text-center text-sm text-on-surface-variant">
              Select or generate a flashcard deck to begin studying.
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
