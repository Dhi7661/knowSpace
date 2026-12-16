'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BookOpen } from 'lucide-react';
import { login } from '@/lib/api/auth';
import { ApiError } from '@/lib/api/types';
import { useAuth } from '@/components/AuthProvider';

const DEMO_EMAIL = 'demo@knowspace.app';
const DEMO_PASSWORD = 'KnowSpaceDemo123!';

export default function LoginPage() {
  const router = useRouter();
  const { setUser } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const performLogin = async (loginEmail: string, loginPassword: string) => {
    if (isSubmitting) return;
    setError(null);
    setIsSubmitting(true);

    try {
      const data = await login({ email: loginEmail.trim(), password: loginPassword });
      setUser(data.user);
      router.replace('/');
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to sign in. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performLogin(email, password);
  };

  const handleDemoLogin = async () => {
    setEmail(DEMO_EMAIL);
    setPassword(DEMO_PASSWORD);
    await performLogin(DEMO_EMAIL, DEMO_PASSWORD);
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
              Sign in to KnowSpace AI
            </h1>
            <p className="text-xs text-on-surface-variant">
              Citation-grounded document workspaces
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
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
            <span className="text-xs font-medium text-on-surface-variant">Password</span>
            <input
              type="password"
              required
              autoComplete="current-password"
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
            {isSubmitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <div className="rounded border border-outline-variant bg-surface p-4 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-on-surface">Public demo account</span>
            <span className="font-mono text-[11px] text-on-surface-variant">Sample docs ready</span>
          </div>
          <p className="text-xs text-on-surface-variant leading-relaxed">
            Email: <code className="text-on-surface">{DEMO_EMAIL}</code>
            <br />
            Password: <code className="text-on-surface">{DEMO_PASSWORD}</code>
          </p>
          <button
            type="button"
            onClick={handleDemoLogin}
            disabled={isSubmitting}
            className="h-9 px-3 rounded border border-outline-variant bg-surface-container text-xs font-medium text-on-surface hover:bg-moss-tint disabled:opacity-50"
          >
            Sign in with demo account
          </button>
        </div>

        <p className="text-xs text-on-surface-variant text-center">
          Don&apos;t have an account?{' '}
          <Link href="/register" className="text-primary font-medium hover:underline">
            Create one
          </Link>
          {' · '}
          <Link href="/privacy" className="text-on-surface-variant hover:text-on-surface underline">
            Privacy
          </Link>
          {' · '}
          <Link href="/share" className="text-primary font-medium hover:underline">
            Direct P2P Share (no sign-in)
          </Link>
        </p>
      </div>
    </div>
  );
}

