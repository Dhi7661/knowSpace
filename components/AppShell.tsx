'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Bell,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  ChevronsUpDown,
  FileText,
  FolderOpen,
  History,
  LayoutDashboard,
  Menu,
  NotebookPen,
  Search,
  Settings,
  Share2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { FEATURES } from '@/lib/features';
import { useAuth } from './AuthProvider';
import { useKnowSpace } from './KnowSpaceProvider';
import { UploadModal } from './UploadModal';
import { CreateWorkspaceModal } from './CreateWorkspaceModal';
import { CommandSearchModal } from './CommandSearchModal';
import { ActivityGlyph } from './WorkspaceIcon';

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface AppShellProps {
  children: React.ReactNode;
  breadcrumbs?: BreadcrumbItem[];
  readerSidebarContext?: {
    workspaceName: string;
    documentTitle: string;
    documentId: string;
    activeChatId?: string;
    onSelectChat?: (chatId: string) => void;
  };
  noMainPadding?: boolean;
}

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard, match: (p: string) => p === '/' },
  {
    href: '/workspaces',
    label: 'Workspaces',
    icon: FolderOpen,
    match: (p: string) => p.startsWith('/workspaces'),
  },
  {
    href: '/documents',
    label: 'Documents',
    icon: FileText,
    match: (p: string) => p.startsWith('/documents'),
  },
  {
    href: '/ai-tools',
    label: 'AI Tools',
    icon: Sparkles,
    match: (p: string) => p.startsWith('/ai-tools'),
  },
  ...(FEATURES.notes
    ? [
        {
          href: '/notes',
          label: 'Notes',
          icon: NotebookPen,
          match: (p: string) => p.startsWith('/notes'),
        },
      ]
    : []),
  {
    href: '/history',
    label: 'History',
    icon: History,
    match: (p: string) => p.startsWith('/history'),
  },
  ...(FEATURES.search
    ? [
        {
          href: '/search',
          label: 'Find Document',
          icon: Search,
          match: (p: string) => p.startsWith('/search'),
        },
      ]
    : []),
  {
    href: '/share',
    label: 'Direct Share',
    icon: Share2,
    match: (p: string) => p.startsWith('/share'),
  },
  {
    href: FEATURES.aiSettings ? '/settings/ai' : '/settings/account',
    label: 'Settings',
    icon: Settings,
    match: (p: string) => p.startsWith('/settings'),
  },
];

export function AppShell({
  children,
  breadcrumbs = [{ label: 'Dashboard' }],
  readerSidebarContext,
  noMainPadding = false,
}: AppShellProps) {
  const pathname = usePathname();
  const { user, logoutUser } = useAuth();
  const {
    accountSettings,
    workspaces,
    chats,
    activities,
    openUploadModal,
    openCommandSearch,
    toast,
    dismissToast,
  } = useKnowSpace();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const isDemoAccount = user?.email === 'demo@knowspace.app';

  const displayName = user?.name || accountSettings.fullName;
  const displayEmail = user?.email || accountSettings.email;

  const initials = useMemo(() => {
    const parts = displayName.trim().split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return displayName.slice(0, 2).toUpperCase() || 'AM';
  }, [displayName]);

  const totalStorageGb = useMemo(() => {
    const mb = workspaces.reduce((sum, w) => sum + w.storageMb, 0);
    return (mb / 1024).toFixed(1);
  }, [workspaces]);

  const storagePercent = Math.min(100, Math.round((Number(totalStorageGb) / 5) * 100));

  const recentChatsForSidebar = useMemo(() => {
    if (!readerSidebarContext) return [];
    const docChats = chats.filter((c) => c.documentId === readerSidebarContext.documentId);
    const others = chats.filter((c) => c.documentId !== readerSidebarContext.documentId);
    return [...docChats, ...others].slice(0, 3);
  }, [chats, readerSidebarContext]);

  const renderSidebarBody = (onNavigate?: () => void) => (
    <div className="flex flex-col justify-between h-full">
      <div className="flex flex-col gap-5 p-4">
        <Link
          href="/"
          onClick={onNavigate}
          className="flex items-center gap-2.5 px-2 pt-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aged-brass"
        >
          <div className="w-7 h-7 rounded bg-sidebar-border border border-aged-brass/40 flex items-center justify-center text-aged-brass shrink-0">
            <BookOpen className="w-4 h-4" aria-hidden="true" />
          </div>
          <span className="font-headline text-base font-semibold text-on-sidebar tracking-tight whitespace-nowrap">
            KnowSpace AI
          </span>
        </Link>

        <nav aria-label="Primary navigation" className="flex flex-col gap-1">
          {NAV_ITEMS.map((item) => {
            const active = item.match(pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-3 px-3 py-2 rounded text-[13px] font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-sidebar-active text-on-sidebar-active'
                    : 'text-sidebar-muted hover:bg-sidebar-border hover:text-on-sidebar'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {readerSidebarContext && (
          <>
            <div className="pt-4 border-t border-sidebar-border flex flex-col gap-2">
              <span className="text-[11px] font-medium text-aged-brass uppercase px-2">
                Active context
              </span>
              <div className="px-2.5 py-2 rounded bg-sidebar-border flex flex-col gap-0.5">
                <span className="text-[11px] text-sidebar-muted truncate">
                  {readerSidebarContext.workspaceName}
                </span>
                <span className="text-xs font-medium text-on-sidebar truncate">
                  {readerSidebarContext.documentTitle}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-sidebar-muted uppercase px-2">
                Recent chats
              </span>
              {recentChatsForSidebar.map((chat) => {
                const isSelected = chat.id === readerSidebarContext.activeChatId;
                if (readerSidebarContext.onSelectChat) {
                  return (
                    <button
                      key={chat.id}
                      type="button"
                      onClick={() => {
                        readerSidebarContext.onSelectChat?.(chat.id);
                        onNavigate?.();
                      }}
                      className={`text-left px-2.5 py-1.5 rounded text-xs truncate transition-colors ${
                        isSelected
                          ? 'bg-sidebar-border text-on-sidebar font-medium'
                          : 'text-sidebar-muted hover:bg-sidebar-border hover:text-on-sidebar'
                      }`}
                    >
                      {chat.title}
                    </button>
                  );
                }
                return (
                  <Link
                    key={chat.id}
                    href={`/documents/${chat.documentId}?chatId=${chat.id}`}
                    onClick={onNavigate}
                    className="px-2.5 py-1.5 rounded text-xs text-sidebar-muted hover:bg-sidebar-border hover:text-on-sidebar truncate"
                  >
                    {chat.title}
                  </Link>
                );
              })}
            </div>
          </>
        )}
      </div>

      <div className="p-4 border-t border-sidebar-border flex flex-col gap-3">
        {!readerSidebarContext && (
          <Link
            href="/settings/usage"
            onClick={onNavigate}
            className="px-2.5 py-2 rounded bg-sidebar-border flex flex-col gap-1.5 hover:bg-sidebar-border/80 transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-aged-brass">Vector index</span>
              <span className="font-mono text-[11px] text-sidebar-muted tabular-nums">
                {totalStorageGb} / 5 GB
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-sidebar overflow-hidden">
              <div
                className="h-full bg-sidebar-active rounded-full transition-all"
                style={{ width: `${storagePercent}%` }}
              />
            </div>
          </Link>
        )}

        <Link
          href="/settings/account"
          onClick={onNavigate}
          className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-sidebar-border transition-colors text-left"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-sidebar-active text-on-sidebar-active flex items-center justify-center text-xs font-medium shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-on-sidebar truncate">
                {accountSettings.fullName}
              </p>
              <p className="text-[11px] text-sidebar-muted truncate">
                {accountSettings.planName}
              </p>
            </div>
          </div>
          <ChevronsUpDown className="w-4 h-4 text-sidebar-muted shrink-0" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );

  return (
    <div
      className={
        noMainPadding
          ? 'min-h-screen lg:h-screen lg:overflow-hidden flex bg-surface text-on-surface'
          : 'min-h-screen flex bg-surface text-on-surface'
      }
    >
      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileNavOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileNavOpen(false)}
              className="fixed inset-0 bg-midnight-botanical/50"
            />
            <motion.aside
              initial={{ x: -240 }}
              animate={{ x: 0 }}
              exit={{ x: -240 }}
              transition={{ duration: 0.18 }}
              className="relative w-60 max-w-xs h-full bg-sidebar text-on-sidebar border-r border-sidebar-border z-50 overflow-y-auto"
            >
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation"
                className="absolute top-4 right-3 p-1 rounded text-sidebar-muted hover:text-on-sidebar"
              >
                <X className="w-4 h-4" />
              </button>
              {renderSidebarBody(() => setMobileNavOpen(false))}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Fixed Desktop Sidebar */}
      <aside className="hidden lg:flex w-60 shrink-0 min-h-screen bg-sidebar text-on-sidebar border-r border-sidebar-border flex-col sticky top-0 h-screen overflow-y-auto">
        {renderSidebarBody()}
      </aside>

      {/* Main Column */}
      <div
        className={
          noMainPadding
            ? 'flex-1 min-w-0 min-h-0 flex flex-col lg:overflow-hidden'
            : 'flex-1 min-w-0 flex flex-col'
        }
      >
        {/* Top Bar */}
        <header className="h-14 shrink-0 bg-surface-container border-b border-outline-variant px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded text-on-surface-variant hover:bg-moss-tint shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 min-w-0">
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={`${crumb.label}-${idx}`}>
                  {idx > 0 && (
                    <ChevronRight
                      className="w-3.5 h-3.5 text-on-surface-variant shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  {crumb.href && idx < breadcrumbs.length - 1 ? (
                    <Link
                      href={crumb.href}
                      className="hidden sm:inline text-[13px] text-on-surface-variant hover:text-on-surface whitespace-nowrap shrink-0"
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="font-title text-sm font-semibold text-on-surface truncate">
                      {crumb.label}
                    </span>
                  )}
                </React.Fragment>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 flex-1 justify-end max-w-2xl relative">
            {/* Global Search Trigger */}
            {FEATURES.search && (
              <button
                type="button"
                onClick={openCommandSearch}
                className="hidden sm:flex items-center justify-between gap-3 flex-1 max-w-sm h-9 px-3 rounded bg-surface border border-outline-variant text-[13px] text-on-surface-variant hover:bg-surface-container focus:outline-none focus:border-secondary transition-colors"
              >
                <span className="flex items-center gap-2 truncate">
                  <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">Find a document by describing its contents...</span>
                </span>
                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-sm bg-surface-container border border-outline-variant shrink-0">
                  ⌘K
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => openUploadModal()}
              className="inline-flex items-center justify-center gap-2 h-9 px-3.5 rounded bg-primary text-on-primary text-[13px] font-medium hover:bg-primary-hover transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Upload documents</span>
              <span className="sm:hidden">Upload</span>
            </button>

            {/* Notifications Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((p) => !p);
                  setProfileOpen(false);
                }}
                aria-label="Notifications"
                className="relative inline-flex items-center justify-center w-9 h-9 rounded text-on-surface-variant hover:bg-moss-tint hover:text-on-surface transition-colors shrink-0"
              >
                <Bell className="w-4 h-4" />
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-surface-container border border-outline-variant rounded-md z-30 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-outline-variant flex items-center justify-between">
                    <span className="text-xs font-semibold text-on-surface">Recent activity</span>
                    <Link
                      href="/settings/usage"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-primary hover:underline"
                    >
                      Usage overview
                    </Link>
                  </div>
                  <div className="divide-y divide-outline-variant max-h-72 overflow-y-auto">
                    {activities.slice(0, 4).map((act) => (
                      <Link
                        key={act.id}
                        href={act.href}
                        onClick={() => setNotifOpen(false)}
                        className="px-4 py-2.5 flex items-start gap-2.5 hover:bg-moss-tint transition-colors"
                      >
                        <ActivityGlyph
                          icon={act.icon}
                          className="w-4 h-4 text-primary shrink-0 mt-0.5"
                        />
                        <div className="min-w-0">
                          <p className="text-xs text-on-surface">{act.description}</p>
                          <span className="font-mono text-[11px] text-on-surface-variant">
                            {act.timeLabel}
                          </span>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((p) => !p);
                  setNotifOpen(false);
                }}
                aria-label="User profile menu"
                className="w-9 h-9 rounded-full bg-primary text-on-primary flex items-center justify-center text-xs font-medium hover:bg-primary-hover transition-colors shrink-0"
              >
                {initials}
              </button>
              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-surface-container border border-outline-variant rounded-md z-30 overflow-hidden">
                  <div className="px-4 py-3 border-b border-outline-variant">
                    <p className="text-xs font-semibold text-on-surface truncate">
                      {displayName}
                    </p>
                    <p className="text-[11px] text-on-surface-variant truncate">
                      {displayEmail}
                    </p>
                  </div>
                  <div className="p-1.5 flex flex-col">
                    {FEATURES.aiSettings && (
                      <Link
                        href="/settings/ai"
                        onClick={() => setProfileOpen(false)}
                        className="px-2.5 py-1.5 rounded text-xs text-on-surface hover:bg-moss-tint"
                      >
                        AI Settings
                      </Link>
                    )}
                    <Link
                      href="/settings/account"
                      onClick={() => setProfileOpen(false)}
                      className="px-2.5 py-1.5 rounded text-xs text-on-surface hover:bg-moss-tint"
                    >
                      Account Settings
                    </Link>
                    <Link
                      href="/settings/usage"
                      onClick={() => setProfileOpen(false)}
                      className="px-2.5 py-1.5 rounded text-xs text-on-surface hover:bg-moss-tint"
                    >
                      Usage Overview
                    </Link>
                    <Link
                      href="/privacy"
                      onClick={() => setProfileOpen(false)}
                      className="px-2.5 py-1.5 rounded text-xs text-on-surface hover:bg-moss-tint"
                    >
                      Privacy Policy
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        void logoutUser();
                      }}
                      className="mt-1 pt-1.5 border-t border-outline-variant px-2.5 py-1.5 rounded text-left text-xs text-error hover:bg-error-container"
                    >
                      Log out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {!bannerDismissed && (
          <div className="shrink-0 bg-moss-tint/60 border-b border-outline-variant px-4 sm:px-6 py-2 flex items-center justify-between gap-3 text-xs text-on-surface-variant">
            <p className="min-w-0">
              {isDemoAccount
                ? 'Public demo account active — deleting this account or the preloaded KnowSpace Sample Library is prohibited. Avoid uploading confidential files.'
                : 'Public demo environment — document text is processed via Google Gemini API. Avoid uploading confidential files.'}{' '}
              <Link href="/privacy" className="text-primary font-medium underline hover:text-primary-hover">
                Privacy Policy
              </Link>
            </p>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              aria-label="Dismiss demo notice"
              className="p-1 rounded text-on-surface-variant hover:text-on-surface shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Main View */}
        {noMainPadding ? (
          <div className="flex-1 min-w-0 min-h-0 flex flex-col lg:overflow-hidden">
            {children}
          </div>
        ) : (
          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto flex flex-col gap-6">
            {children}
          </main>
        )}
      </div>

      {/* Modals */}
      <UploadModal />
      <CreateWorkspaceModal />
      {FEATURES.search && <CommandSearchModal />}

      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-md bg-midnight-botanical text-on-sidebar border border-aged-brass/40 text-xs font-medium"
          >
            <CheckCircle2 className="w-4 h-4 text-aged-brass shrink-0" />
            <span>{toast.message}</span>
            <button
              type="button"
              onClick={dismissToast}
              aria-label="Dismiss notification"
              className="ml-1 text-sidebar-muted hover:text-on-sidebar"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
