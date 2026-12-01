'use client';

import React, { useState } from 'react';
import { Cpu, RotateCcw, Save } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { SettingsSubNav } from '@/components/SettingsSubNav';
import { useKnowSpace } from '@/components/KnowSpaceProvider';
import { AISettings } from '@/lib/types';

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="py-3.5 flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-on-surface">{label}</p>
        <p className="text-xs text-on-surface-variant mt-0.5">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors ${
          checked
            ? 'bg-primary border-primary'
            : 'bg-surface border-outline-variant'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-paper-white transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0.5'
          } mt-[1px]`}
        />
      </button>
    </div>
  );
}

export default function AISettingsPage() {
  const { aiSettings, saveAISettings, resetAISettings } = useKnowSpace();
  const [localDraft, setLocalDraft] = useState<AISettings | null>(null);

  const draft = localDraft ?? aiSettings;
  const setDraft = (next: AISettings) => setLocalDraft(next);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveAISettings(draft);
    setLocalDraft(null);
  };

  return (
    <AppShell
      breadcrumbs={[
        { label: 'Settings', href: '/settings/ai' },
        { label: 'AI Settings' },
      ]}
    >
      <section className="flex flex-col gap-3">
        <div>
          <h1 className="font-headline text-xl font-semibold text-on-surface tracking-tight">
            Settings
          </h1>
          <p className="text-sm text-on-surface-variant">
            Configure model defaults, citation grounding behavior, and response formatting.
          </p>
        </div>
        <SettingsSubNav />
      </section>

      <form onSubmit={handleSave} className="max-w-3xl flex flex-col gap-6">
        {/* Provider & Default Model */}
        <section className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-5">
          <h2 className="font-headline text-base font-semibold text-on-surface">
            Provider & Default Model
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-on-surface-variant">AI Provider</span>
              <input
                type="text"
                readOnly
                value={draft.provider}
                className="h-9 px-3 rounded bg-surface-container-low border border-outline-variant text-sm text-on-surface-variant cursor-default"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-on-surface-variant">Default Model</span>
              <select
                value={draft.defaultModel}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    defaultModel: e.target.value as
                      | 'gemini-4-hydrogen'
                      | 'gemini-3.1-flash-lite',
                  })
                }
                className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
              >
                <option value="gemini-4-hydrogen">Gemini 4 Hydrogen</option>
                <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite</option>
              </select>
            </label>
          </div>

          <div className="p-3.5 rounded bg-accent-tint border border-aged-brass flex items-start gap-3">
            <Cpu className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <div className="text-xs text-on-surface">
              <p className="font-semibold">
                {draft.defaultModel === 'gemini-4-hydrogen'
                  ? 'Gemini 4 Hydrogen — Balanced Citation Synthesis'
                  : 'Gemini 3.1 Flash Lite — High-Speed Document Indexing'}
              </p>
              <p className="text-on-surface-variant mt-0.5">
                {draft.defaultModel === 'gemini-4-hydrogen'
                  ? 'Optimized for multi-page synthesis, structured comparisons, and exact quote provenance.'
                  : 'Low-latency throughput suited for rapid quiz generation, summaries, and quick Q&A.'}
              </p>
            </div>
          </div>
        </section>

        {/* Response & Grounding Behavior */}
        <section className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-5">
          <h2 className="font-headline text-base font-semibold text-on-surface">
            Response & Grounding Behavior
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-on-surface-variant">
                Response style
              </span>
              <select
                value={draft.responseStyle}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    responseStyle: e.target.value as AISettings['responseStyle'],
                  })
                }
                className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
              >
                <option value="Structured & concise">Structured & concise</option>
                <option value="Detailed analytical">Detailed analytical</option>
                <option value="Executive brief">Executive brief</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-on-surface-variant">
                Default document context
              </span>
              <select
                value={draft.defaultContext}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    defaultContext: e.target.value as AISettings['defaultContext'],
                  })
                }
                className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
              >
                <option value="Current workspace">Current workspace</option>
                <option value="Active document only">Active document only</option>
                <option value="Entire knowledge library">Entire knowledge library</option>
              </select>
            </label>
          </div>

          <div className="divide-y divide-outline-variant border-t border-outline-variant">
            <ToggleRow
              label="Inline page citations"
              description="Attach clickable [Source] and [Page] badges inside every assistant response."
              checked={draft.inlinePageCitations}
              onChange={(val) => setDraft({ ...draft, inlinePageCitations: val })}
            />
            <ToggleRow
              label="Auto-highlight cited passages"
              description="Automatically jump to and highlight the cited page when new answers arrive."
              checked={draft.autoHighlightPassages}
              onChange={(val) => setDraft({ ...draft, autoHighlightPassages: val })}
            />
            <ToggleRow
              label="Strict source grounding"
              description="Instruct the model to answer exclusively from indexed document pages and decline extrapolation."
              checked={draft.strictSourceGrounding}
              onChange={(val) => setDraft({ ...draft, strictSourceGrounding: val })}
            />
          </div>
        </section>

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={resetAISettings}
            className="h-9 px-3.5 rounded border border-outline-variant bg-surface-container text-xs font-medium text-on-surface hover:bg-moss-tint inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset to defaults</span>
          </button>
          <button
            type="submit"
            className="h-9 px-4 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-hover inline-flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save changes</span>
          </button>
        </div>
      </form>
    </AppShell>
  );
}
