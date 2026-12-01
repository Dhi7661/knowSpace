'use client';

import React from 'react';
import { Sparkles } from 'lucide-react';

export function AiUnavailable() {
  return (
    <div className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col items-start gap-2">
      <div className="inline-flex items-center gap-2 text-on-surface-variant">
        <Sparkles className="w-4 h-4" />
        <span className="font-title text-sm font-semibold text-on-surface">
          AI Unavailable
        </span>
      </div>
      <p className="text-sm text-on-surface-variant">
        This feature is not available yet.
      </p>
    </div>
  );
}
