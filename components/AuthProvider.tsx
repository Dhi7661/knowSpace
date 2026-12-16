'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { AuthUser, deleteAccount, getMe, logout } from '@/lib/api/auth';
import { ApiError } from '@/lib/api/types';

const PUBLIC_ROUTES = new Set(['/login', '/register', '/privacy', '/share']);
const GUEST_ONLY_ROUTES = new Set(['/login', '/register']);
const SESSION_USER_HINT_KEY = 'knowspace_session_user_hint';

function readSessionHint(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_USER_HINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthUser>;
    if (
      typeof parsed?.id === 'string' &&
      typeof parsed?.email === 'string' &&
      typeof parsed?.name === 'string'
    ) {
      return {
        id: parsed.id,
        email: parsed.email,
        name: parsed.name,
        createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeSessionHint(user: AuthUser | null) {
  if (typeof window === 'undefined') return;
  try {
    if (user) {
      window.sessionStorage.setItem(SESSION_USER_HINT_KEY, JSON.stringify(user));
    } else {
      window.sessionStorage.removeItem(SESSION_USER_HINT_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

async function fetchMeWithWakingRetry(): Promise<{ user: AuthUser } | null> {
  const maxAttempts = 4;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const data = await getMe();
      if (data && data.user) {
        return data;
      }
      // Empty/non-JSON 200 (e.g., Render HTML waking interstitial) -> retry
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, attempt * 2000));
        continue;
      }
      return null;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        throw err;
      }
      const isTransient =
        !(err instanceof ApiError) ||
        err.status === 502 ||
        err.status === 503 ||
        err.status === 504;
      if (isTransient && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, attempt * 2000));
        continue;
      }
      throw err;
    }
  }
  return null;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  setUser: (user: AuthUser | null) => void;
  refreshUser: () => Promise<void>;
  logoutUser: () => Promise<void>;
  deleteCurrentAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUserState] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const setUser = useCallback((nextUser: AuthUser | null) => {
    setUserState(nextUser);
    writeSessionHint(nextUser);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const data = await fetchMeWithWakingRetry();
      if (data?.user) {
        setUser(data.user);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, [setUser]);

  useEffect(() => {
    let cancelled = false;
    const hint = readSessionHint();
    if (hint) {
      Promise.resolve().then(() => {
        if (cancelled) return;
        // Unblock UI immediately on soft/deploy-skew reload while real cookie check finishes
        setUserState(hint);
        setLoading(false);
      });
    }

    fetchMeWithWakingRetry()
      .then((data) => {
        if (cancelled) return;
        if (data?.user) {
          setUser(data.user);
        } else if (!hint) {
          setUser(null);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          setUser(null);
        } else if (!hint) {
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [setUser]);

  const isPublic = PUBLIC_ROUTES.has(pathname);
  const isGuestOnly = GUEST_ONLY_ROUTES.has(pathname);

  useEffect(() => {
    if (loading) return;
    if (!user && !isPublic) {
      router.replace('/login');
    } else if (user && isGuestOnly) {
      router.replace('/');
    }
  }, [loading, user, isPublic, isGuestOnly, router]);

  const logoutUser = useCallback(async () => {
    await logout().catch(() => undefined);
    setUser(null);
    router.replace('/login');
  }, [router, setUser]);

  const deleteCurrentAccount = useCallback(async () => {
    await deleteAccount();
    setUser(null);
    router.replace('/login');
  }, [router, setUser]);

  const shouldBlock = !isPublic && (loading || !user);
  const [slowLoad, setSlowLoad] = useState(false);

  useEffect(() => {
    if (!shouldBlock) return;
    const timer = window.setTimeout(() => setSlowLoad(true), 4500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [shouldBlock]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        setUser,
        refreshUser,
        logoutUser,
        deleteCurrentAccount,
      }}
    >
      {shouldBlock ? (
        <div className="min-h-screen bg-surface flex items-center justify-center p-4">
          <div className="flex flex-col items-center gap-2.5 text-center">
            <Loader2 className="w-5 h-5 animate-spin text-primary" />
            <p className="text-sm font-medium text-on-surface">Loading KnowSpace...</p>
            <p className="text-xs text-on-surface-variant max-w-xs">
              {slowLoad
                ? 'Still connecting to the server, thank you for your patience...'
                : 'Preparing your workspace...'}
            </p>
          </div>
        </div>
      ) : (
        children
      )}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
