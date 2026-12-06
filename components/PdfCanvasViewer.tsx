'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';

interface PdfCanvasViewerProps {
  pdfBytes: ArrayBuffer;
  currentPage: number;
  zoomPercent: number;
  fitWidth: boolean;
  onNumPages?: (numPages: number) => void;
  onRenderError?: (message: string) => void;
}

interface PdfPageHandle {
  getViewport: (opts: { scale: number }) => { width: number; height: number };
  render: (opts: {
    canvasContext: CanvasRenderingContext2D;
    viewport: { width: number; height: number };
    canvas: HTMLCanvasElement;
  }) => { promise: Promise<void>; cancel?: () => void };
}

interface PdfDocHandle {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfPageHandle>;
  destroy: () => Promise<void>;
}

export function PdfCanvasViewer({
  pdfBytes,
  currentPage,
  zoomPercent,
  fitWidth,
  onNumPages,
  onRenderError,
}: PdfCanvasViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasMapRef = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const pageWrapMapRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const onNumPagesRef = useRef(onNumPages);
  const onRenderErrorRef = useRef(onRenderError);

  useEffect(() => {
    onNumPagesRef.current = onNumPages;
    onRenderErrorRef.current = onRenderError;
  });

  const [loadedPdf, setLoadedPdf] = useState<{
    bytes: ArrayBuffer;
    doc: PdfDocHandle;
    numPages: number;
  } | null>(null);
  const [containerWidth, setContainerWidth] = useState(760);

  // Measure available container width for Fit-width mode
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width && width > 100) {
        setContainerWidth(Math.floor(width));
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Load PDF document once per fetched ArrayBuffer
  useEffect(() => {
    let cancelled = false;
    let loadingTask: { promise: Promise<unknown>; destroy?: () => Promise<void> } | null = null;
    let loadedDoc: PdfDocHandle | null = null;

    const load = async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

        loadingTask = pdfjs.getDocument({
          data: new Uint8Array(pdfBytes.slice(0)),
        }) as unknown as { promise: Promise<unknown>; destroy?: () => Promise<void> };
        const doc = (await loadingTask.promise) as unknown as PdfDocHandle;
        if (cancelled) {
          if (loadingTask && typeof loadingTask.destroy === 'function') {
            await loadingTask.destroy().catch(() => undefined);
          }
          return;
        }
        loadedDoc = doc;
        setLoadedPdf({ bytes: pdfBytes, doc, numPages: doc.numPages });
        onNumPagesRef.current?.(doc.numPages);
      } catch (err) {
        if (!cancelled) {
          onRenderErrorRef.current?.(
            err instanceof Error ? err.message : 'Unable to render PDF pages.'
          );
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
      void loadedDoc;
      if (loadingTask && typeof loadingTask.destroy === 'function') {
        void Promise.resolve(loadingTask.destroy()).catch(() => undefined);
      }
    };
  }, [pdfBytes]);

  const activeDoc = loadedPdf && loadedPdf.bytes === pdfBytes ? loadedPdf.doc : null;
  const numPages = loadedPdf && loadedPdf.bytes === pdfBytes ? loadedPdf.numPages : 0;

  // Render pages cleanly onto canvases when doc or zoom changes
  useEffect(() => {
    if (!activeDoc || numPages === 0) return;
    let cancelled = false;
    const activeTasks: Array<{ cancel?: () => void }> = [];

    const renderPages = async () => {
      const outputDpr = Math.min(window.devicePixelRatio || 1, 2);

      for (let pageNo = 1; pageNo <= numPages; pageNo += 1) {
        if (cancelled) return;
        const canvas = canvasMapRef.current.get(pageNo);
        if (!canvas) continue;

        const page = await activeDoc.getPage(pageNo);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const scale = fitWidth
          ? Math.max(0.5, (containerWidth - 16) / baseViewport.width)
          : Math.max(0.5, (zoomPercent / 100) * 1.15);

        const viewport = page.getViewport({ scale });
        const context = canvas.getContext('2d');
        if (!context) continue;

        canvas.width = Math.floor(viewport.width * outputDpr);
        canvas.height = Math.floor(viewport.height * outputDpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        context.setTransform(outputDpr, 0, 0, outputDpr, 0, 0);
        const task = page.render({ canvasContext: context, viewport, canvas });
        activeTasks.push(task);
        try {
          await task.promise;
        } catch {
          if (cancelled) return;
        }
      }
    };

    void renderPages();

    return () => {
      cancelled = true;
      for (const task of activeTasks) {
        task.cancel?.();
      }
    };
  }, [activeDoc, numPages, zoomPercent, fitWidth, containerWidth]);

  // Smoothly scroll to currentPage without reloading the PDF
  useEffect(() => {
    if (numPages === 0) return;
    const target = pageWrapMapRef.current.get(currentPage);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [currentPage, numPages]);

  if (!activeDoc || numPages === 0) {
    return (
      <div
        ref={containerRef}
        className="w-full min-h-[420px] rounded-md border border-outline-variant bg-surface-container flex items-center justify-center gap-2 text-xs text-on-surface-variant"
      >
        <Loader2 className="w-4 h-4 animate-spin text-primary" />
        <span>Rendering PDF pages...</span>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="w-full flex flex-col items-center gap-4">
      {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNo) => {
        const isCurrent = pageNo === currentPage;
        return (
          <div
            key={pageNo}
            ref={(el) => {
              if (el) pageWrapMapRef.current.set(pageNo, el);
              else pageWrapMapRef.current.delete(pageNo);
            }}
            className={`scroll-mt-4 rounded-md bg-white p-2 border transition-colors ${
              isCurrent ? 'border-primary ring-2 ring-primary/20' : 'border-outline-variant'
            }`}
          >
            <div className="flex items-center justify-between px-1 pb-1.5 text-[11px] font-mono text-on-surface-variant">
              <span>Page {pageNo}</span>
              <span>
                {pageNo} / {numPages}
              </span>
            </div>
            <canvas
              ref={(el) => {
                if (el) canvasMapRef.current.set(pageNo, el);
                else canvasMapRef.current.delete(pageNo);
              }}
              className="block max-w-full h-auto rounded-sm"
            />
          </div>
        );
      })}
    </div>
  );
}
