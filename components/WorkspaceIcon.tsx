'use client';

import React from 'react';
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  Brain,
  CheckCircle2,
  Clock,
  Compass,
  FileCode2,
  FileSpreadsheet,
  FileText,
  GitCompareArrows,
  HelpCircle,
  Layers,
  MessageSquare,
  Sparkles,
  Upload,
} from 'lucide-react';
import { ActivityItem, DocumentFileType, DocumentStatus, Workspace } from '@/lib/types';

export function WorkspaceGlyph({
  icon,
  className = 'w-4 h-4',
}: {
  icon: Workspace['icon'];
  className?: string;
}) {
  switch (icon) {
    case 'analytics':
      return <BarChart3 className={className} aria-hidden="true" />;
    case 'neurology':
      return <Brain className={className} aria-hidden="true" />;
    case 'strategy':
      return <Compass className={className} aria-hidden="true" />;
    case 'book':
    default:
      return <BookOpen className={className} aria-hidden="true" />;
  }
}

export function DocumentFileGlyph({
  fileType,
  status,
  className = 'w-4 h-4',
}: {
  fileType: DocumentFileType;
  status?: DocumentStatus;
  className?: string;
}) {
  if (status === 'Failed' || status === 'FAILED') {
    return <AlertCircle className={`${className} text-error`} aria-hidden="true" />;
  }
  if (
    status === 'Processing' ||
    status === 'QUEUED' ||
    status === 'EXTRACTING' ||
    status === 'EMBEDDING'
  ) {
    return <Clock className={`${className} text-warning`} aria-hidden="true" />;
  }
  switch (fileType) {
    case 'PDF':
      return <FileText className={`${className} text-primary`} aria-hidden="true" />;
    case 'DOCX':
      return <FileSpreadsheet className={`${className} text-info`} aria-hidden="true" />;
    case 'MD':
      return <FileCode2 className={`${className} text-secondary`} aria-hidden="true" />;
    case 'TXT':
    default:
      return <FileText className={`${className} text-on-surface-variant`} aria-hidden="true" />;
  }
}

export function ActivityGlyph({
  icon,
  className = 'w-4 h-4',
}: {
  icon: ActivityItem['icon'];
  className?: string;
}) {
  switch (icon) {
    case 'summarize':
      return <Sparkles className={className} aria-hidden="true" />;
    case 'forum':
      return <MessageSquare className={className} aria-hidden="true" />;
    case 'quiz':
      return <HelpCircle className={className} aria-hidden="true" />;
    case 'upload_file':
      return <Upload className={className} aria-hidden="true" />;
    case 'style':
      return <Layers className={className} aria-hidden="true" />;
    case 'compare_arrows':
      return <GitCompareArrows className={className} aria-hidden="true" />;
    default:
      return <Sparkles className={className} aria-hidden="true" />;
  }
}

export function DocumentStatusBadge({
  status,
  progress,
  errorMessage,
}: {
  status: DocumentStatus;
  progress?: number;
  errorMessage?: string;
}) {
  if (status === 'READY' || status === 'Indexed') {
    return (
      <span
        role="status"
        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm bg-success-container text-on-success-container text-xs font-medium whitespace-nowrap"
      >
        <CheckCircle2 className="w-3 h-3 text-success shrink-0" aria-hidden="true" />
        <span>{status === 'READY' ? 'READY' : 'Indexed'}</span>
      </span>
    );
  }
  if (
    status === 'QUEUED' ||
    status === 'EXTRACTING' ||
    status === 'EMBEDDING' ||
    status === 'Processing'
  ) {
    const label =
      status === 'Processing' ? `Processing ${progress ?? 64}%` : status;
    return (
      <span
        role="status"
        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm bg-warning-container text-on-warning-container text-xs font-medium whitespace-nowrap tabular-nums"
      >
        <Clock className="w-3 h-3 text-warning shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span
      role="status"
      title={errorMessage || 'Processing failed'}
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm bg-error-container text-on-error-container text-xs font-medium whitespace-nowrap"
    >
      <AlertCircle className="w-3 h-3 text-error shrink-0" aria-hidden="true" />
      <span>{status === 'FAILED' ? 'FAILED' : 'Failed upload'}</span>
    </span>
  );
}
