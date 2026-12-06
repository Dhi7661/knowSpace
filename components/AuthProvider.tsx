'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AuthUser, deleteAccount, getMe, logout } from '@/lib/api/auth';

const PUBLIC_ROUTES = new Set(['/login', '/register', '/privacy']);
const GUEST_ONLY_ROUTES = new Set(['/login', '/register']);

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
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const data = await getMe();
      setUser(data.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    getMe()
      .then((data) => {
        if (!cancelled) setUser(data.user);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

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
    await logout();
    setUser(null);
    router.replace('/login');
  }, [router]);

  const deleteCurrentAccount = useCallback(async () => {
    await deleteAccount();
    setUser(null);
    router.replace('/login');
  }, [router]);

  const shouldBlock = !isPublic && (loading || !user);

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
        <div className="min-h-screen bg-surface flex items-center justify-center text-sm text-on-surface-variant">
          Checking session...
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
