'use client';

import React, { useMemo } from 'react';
import ReactMarkdown from 'react-markdown';

interface ChatMessageBodyProps {
  content: string;
  validSourceNos: Set<number>;
  onCitationClick: (sourceNo: number) => void;
}

function injectCitationLinks(
  markdown: string,
  validSourceNos: Set<number>
): string {
  if (validSourceNos.size === 0) return markdown;
  const parts = markdown.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return parts
    .map((part, idx) => {
      // Preserve code blocks & inline code untouched
      if (idx % 2 === 1) return part;
      return part.replace(/\[(\d+)\](?!\()/g, (full, digits) => {
        const num = Number.parseInt(digits, 10);
        return validSourceNos.has(num) ? `[${digits}](#cite-${digits})` : full;
      });
    })
    .join('');
}

export function ChatMessageBody({
  content,
  validSourceNos,
  onCitationClick,
}: ChatMessageBodyProps) {
  const transformed = useMemo(
    () => injectCitationLinks(content, validSourceNos),
    [content, validSourceNos]
  );

  return (
    <div className="text-[13px] leading-relaxed text-on-surface space-y-2 break-words">
      <ReactMarkdown
        components={{
          p: ({ children }) => <p className="leading-relaxed">{children}</p>,
          ul: ({ children }) => (
            <ul className="list-disc pl-4 space-y-1">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal pl-4 space-y-1">{children}</ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          h1: ({ children }) => (
            <h3 className="font-headline text-sm font-semibold pt-1">{children}</h3>
          ),
          h2: ({ children }) => (
            <h3 className="font-headline text-sm font-semibold pt-1">{children}</h3>
          ),
          h3: ({ children }) => (
            <h4 className="font-headline text-[13px] font-semibold pt-0.5">
              {children}
            </h4>
          ),
          strong: ({ children }) => (
            <strong className="font-semibold text-on-surface">{children}</strong>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-outline-variant pl-2.5 text-on-surface-variant italic">
              {children}
            </blockquote>
          ),
          code: ({ className, children }) => {
            const isBlock = Boolean(className?.includes('language-'));
            if (isBlock) {
              return (
                <code className="block bg-surface p-2 rounded border border-outline-variant font-mono text-[11px] overflow-x-auto">
                  {children}
                </code>
              );
            }
            return (
              <code className="px-1 py-0.5 rounded bg-surface border border-outline-variant font-mono text-[11px]">
                {children}
              </code>
            );
          },
          a: ({ href, children }) => {
            if (href?.startsWith('#cite-')) {
              const sourceNo = Number.parseInt(href.slice('#cite-'.length), 10);
              return (
                <button
                  type="button"
                  onClick={() => onCitationClick(sourceNo)}
                  title={`View source [${sourceNo}]`}
                  className="inline-flex items-center justify-center align-baseline mx-0.5 px-1.5 py-0 rounded bg-accent-tint border border-aged-brass font-mono text-[10px] font-semibold text-on-surface hover:bg-moss-selected cursor-pointer"
                >
                  [{sourceNo}]
                </button>
              );
            }
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline hover:opacity-80"
              >
                {children}
              </a>
            );
          },
        }}
      >
        {transformed}
      </ReactMarkdown>
    </div>
  );
}

