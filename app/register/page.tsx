'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BookOpen } from 'lucide-react';
import { register } from '@/lib/api/auth';
import { ApiError } from '@/lib/api/types';
import { useAuth } from '@/components/AuthProvider';

export default function RegisterPage() {
  const router = useRouter();
  const { setUser } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setError(null);
    setIsSubmitting(true);

    try {
      const data = await register({
        name: name.trim(),
        email: email.trim(),
        password,
      });
      setUser(data.user);
      router.replace('/');
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to create account. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-surface-container border border-outline-variant rounded-md p-6 sm:p-8 flex flex-col gap-6">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded bg-primary text-on-primary flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-headline text-lg font-semibold text-on-surface">
              Create your account
            </h1>
            <p className="text-xs text-on-surface-variant">
              Start organizing documents in KnowSpace AI
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface-variant">Full name</span>
            <input
              type="text"
              required
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Alex Mercer"
              className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface-variant">Email address</span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface-variant">
              Password (at least 8 characters)
            </span>
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="h-9 px-3 rounded bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-secondary"
            />
          </label>

          {error && (
            <div className="p-3 rounded bg-error-container text-xs text-on-error-container">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="h-10 px-4 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-hover disabled:opacity-50"
          >
            {isSubmitting ? 'Creating account...' : 'Create account'}
          </button>
        </form>

        <p className="text-xs text-on-surface-variant text-center">
          Already have an account?{' '}
          <Link href="/login" className="text-primary font-medium hover:underline">
            Sign in
          </Link>
          {' · '}
          <Link href="/privacy" className="text-on-surface-variant hover:text-on-surface underline">
            Privacy
          </Link>
        </p>
      </div>
    </div>
  );
}

