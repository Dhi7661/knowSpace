'use client';

import React, { useState } from 'react';
import { FolderPlus, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useKnowSpace } from './KnowSpaceProvider';

export function CreateWorkspaceModal() {
  const { isCreateWorkspaceOpen, closeCreateWorkspaceModal, createWorkspace } =
    useKnowSpace();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'Shared' | 'Private'>('Shared');
  const [icon, setIcon] = useState<'analytics' | 'neurology' | 'strategy' | 'book'>('analytics');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await createWorkspace({
        name,
        description,
        visibility,
        icon,
        accentStyle: visibility === 'Shared' ? 'primary' : 'moss',
      });
      setName('');
      setDescription('');
      setVisibility('Shared');
      closeCreateWorkspaceModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create workspace.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isCreateWorkspaceOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-ws-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeCreateWorkspaceModal}
            className="fixed inset-0 bg-midnight-botanical/50"
          />
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 w-full max-w-md bg-surface-container border border-outline-variant rounded-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-outline-variant flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FolderPlus className="w-4 h-4 text-primary" />
                <h2
                  id="create-ws-title"
                  className="font-headline text-base font-semibold text-on-surface"
                >
                  Create workspace
                </h2>
              </div>
              <button
                type="button"
                onClick={closeCreateWorkspaceModal}
                aria-label="Close modal"
                className="w-8 h-8 rounded flex items-center justify-center text-on-surface-variant hover:bg-moss-tint"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-on-surface-variant">Workspace name</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Regulatory & Compliance"
                  className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-secondary"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-on-surface-variant">Description</span>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What documents and research questions live in this workspace?"
                  className="p-3 rounded bg-surface border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-secondary resize-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-on-surface-variant">Visibility</span>
                  <select
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as 'Shared' | 'Private')}
                    className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
                  >
                    <option value="Shared">Shared</option>
                    <option value="Private">Private</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-on-surface-variant">Category icon</span>
                  <select
                    value={icon}
                    onChange={(e) =>
                      setIcon(e.target.value as 'analytics' | 'neurology' | 'strategy' | 'book')
                    }
                    className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
                  >
                    <option value="analytics">Analytics & Reports</option>
                    <option value="neurology">Technical & ML</option>
                    <option value="strategy">Strategy & Planning</option>
                    <option value="book">Research & Notes</option>
                  </select>
                </label>
              </div>

              {error && (
                <div className="p-3 rounded bg-error-container text-xs text-on-error-container">
                  {error}
                </div>
              )}

              <div className="pt-2 border-t border-outline-variant flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={closeCreateWorkspaceModal}
                  className="h-9 px-3.5 rounded border border-outline-variant bg-surface text-sm font-medium text-on-surface hover:bg-moss-tint"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-9 px-4 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-hover disabled:opacity-50"
                >
                  {submitting ? 'Creating...' : 'Create workspace'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
