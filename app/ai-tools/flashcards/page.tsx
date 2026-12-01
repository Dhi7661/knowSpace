'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Layers } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { AiUnavailable } from '@/components/AiUnavailable';
import { useKnowSpace } from '@/components/KnowSpaceProvider';

export default function FlashcardsPage() {
  const {
    documents,
    aiSettings,
    flashcardDecks,
    addFlashcardDeck,
    updateFlashcardStatus,
    recordToolRun,
  } = useKnowSpace();

  const indexedDocs = documents.filter(
    (d) => d.status === 'READY' || d.status === 'Indexed'
  );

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

  const handleGenerateDeck = (e: React.FormEvent) => {
    e.preventDefault();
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
          <AiUnavailable />
        </section>
      </div>
    </AppShell>
  );
}
