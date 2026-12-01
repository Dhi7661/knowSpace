'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BarChart3, Cpu, UserCog } from 'lucide-react';
import { FEATURES } from '@/lib/features';

const SETTINGS_TABS = [
  ...(FEATURES.aiSettings ? [{ href: '/settings/ai', label: 'AI Settings', icon: Cpu }] : []),
  { href: '/settings/account', label: 'Account Settings', icon: UserCog },
  { href: '/settings/usage', label: 'Usage Overview', icon: BarChart3 },
];

export function SettingsSubNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Settings sections"
      className="flex items-center gap-1 border-b border-outline-variant overflow-x-auto"
    >
      {SETTINGS_TABS.map((tab) => {
        const active = pathname === tab.href;
        const Icon = tab.icon;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium whitespace-nowrap border-b-2 transition-colors ${
              active
                ? 'border-primary text-on-surface font-semibold'
                : 'border-transparent text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
