'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Save } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { SettingsSubNav } from '@/components/SettingsSubNav';
import { useAuth } from '@/components/AuthProvider';
import { useKnowSpace } from '@/components/KnowSpaceProvider';
import { AccountSettings } from '@/lib/types';

export default function AccountSettingsPage() {
  const { user, deleteCurrentAccount } = useAuth();
  const { accountSettings, saveAccountSettings, resetDemoWorkspaceData } = useKnowSpace();
  const [localDraft, setLocalDraft] = useState<AccountSettings | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const draft = localDraft ?? {
    ...accountSettings,
    fullName: user?.name || accountSettings.fullName,
    email: user?.email || accountSettings.email,
  };
  const setDraft = (next: AccountSettings) => setLocalDraft(next);

  const initials = draft.fullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveAccountSettings(draft);
    setLocalDraft(null);
  };

  return (
    <AppShell
      breadcrumbs={[
        { label: 'Settings', href: '/settings/ai' },
        { label: 'Account Settings' },
      ]}
    >
      <section className="flex flex-col gap-3">
        <div>
          <h1 className="font-headline text-xl font-semibold text-on-surface tracking-tight">
            Settings
          </h1>
          <p className="text-sm text-on-surface-variant">
            Manage your profile identity, workspace appearance, notifications, and privacy preferences.
          </p>
        </div>
        <SettingsSubNav />
      </section>

      <div className="max-w-3xl flex flex-col gap-6">
        <form onSubmit={handleSave} className="flex flex-col gap-6">
          {/* Profile Info */}
          <section className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-5">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-full bg-primary text-on-primary flex items-center justify-center font-headline text-base font-semibold shrink-0">
                  {initials || 'AM'}
                </div>
                <div>
                  <h2 className="font-headline text-base font-semibold text-on-surface">
                    Profile information
                  </h2>
                  <p className="text-xs text-on-surface-variant">
                    Plan: {draft.planName}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-on-surface-variant">Full name</span>
                <input
                  type="text"
                  required
                  value={draft.fullName}
                  onChange={(e) => setDraft({ ...draft, fullName: e.target.value })}
                  className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-on-surface-variant">Email address</span>
                <input
                  type="email"
                  required
                  value={draft.email}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                  className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
                />
              </label>
            </div>
          </section>

          {/* Appearance & Notifications */}
          <section className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-5">
            <h2 className="font-headline text-base font-semibold text-on-surface">
              Appearance & Notifications
            </h2>

            <label className="flex flex-col gap-1.5 max-w-sm">
              <span className="text-xs font-medium text-on-surface-variant">
                Workspace theme
              </span>
              <select
                value={draft.theme}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    theme: e.target.value as AccountSettings['theme'],
                  })
                }
                className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
              >
                <option value="Botanical & Parchment">Botanical & Parchment</option>
                <option value="High-contrast Parchment">High-contrast Parchment</option>
              </select>
            </label>

            <div className="divide-y divide-outline-variant border-t border-outline-variant">
              <div className="py-3.5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-on-surface">
                    Document indexing alerts
                  </p>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Notify when newly uploaded files finish vector indexing.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.indexingAlerts}
                  onClick={() =>
                    setDraft({ ...draft, indexingAlerts: !draft.indexingAlerts })
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border transition-colors ${
                    draft.indexingAlerts
                      ? 'bg-primary border-primary'
                      : 'bg-surface border-outline-variant'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full bg-paper-white transition-transform mt-[1px] ${
                      draft.indexingAlerts ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              <div className="py-3.5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-on-surface">Study reminders</p>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Surface flashcards marked for revision during weekly reviews.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.studyReminders}
                  onClick={() =>
                    setDraft({ ...draft, studyReminders: !draft.studyReminders })
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border transition-colors ${
                    draft.studyReminders
                      ? 'bg-primary border-primary'
                      : 'bg-surface border-outline-variant'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full bg-paper-white transition-transform mt-[1px] ${
                      draft.studyReminders ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            </div>
          </section>

          {/* Data & Privacy */}
          <section className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-4">
            <h2 className="font-headline text-base font-semibold text-on-surface">
              Data & Privacy
            </h2>
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-on-surface">
                  Keep documents private
                </p>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Prevent uploaded files from being used outside your active workspace sessions.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draft.keepDocumentsPrivate}
                onClick={() =>
                  setDraft({
                    ...draft,
                    keepDocumentsPrivate: !draft.keepDocumentsPrivate,
                  })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border transition-colors ${
                  draft.keepDocumentsPrivate
                    ? 'bg-primary border-primary'
                    : 'bg-surface border-outline-variant'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-paper-white transition-transform mt-[1px] ${
                    draft.keepDocumentsPrivate ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
          </section>

          <div className="flex justify-end">
            <button
              type="submit"
              className="h-9 px-4 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-hover inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save changes</span>
            </button>
          </div>
        </form>

        {/* Danger Zone */}
        <section className="bg-surface-container border border-error/40 rounded-md p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-error shrink-0 mt-0.5" />
            <div>
              <h2 className="font-headline text-sm font-semibold text-on-surface">
                Reset workspace & account state
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                {user?.email === 'demo@knowspace.app'
                  ? 'Account deletion is disabled for the shared public demo account. Register a personal account to test account deletion.'
                  : 'Clears locally uploaded documents, notes, and chat modifications back to defaults.'}
              </p>
            </div>
          </div>

          {user?.email === 'demo@knowspace.app' ? (
            <Link
              href="/register"
              className="h-9 px-3.5 rounded border border-outline-variant bg-surface text-xs font-medium text-on-surface hover:bg-moss-tint inline-flex items-center whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              Protected in demo
            </Link>
          ) : !confirmResetOpen ? (
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              className="h-9 px-3.5 rounded bg-error-container text-on-error-container text-xs font-medium hover:opacity-90 whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              Delete account data
            </button>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="h-8 px-3 rounded border border-outline-variant bg-surface text-xs text-on-surface"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  resetDemoWorkspaceData();
                  setConfirmResetOpen(false);
                  await deleteCurrentAccount();
                }}
                className="h-8 px-3 rounded bg-error text-on-error text-xs font-medium"
              >
                Confirm delete
              </button>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
