import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clipboard, CornerDownLeft, Search, X } from 'lucide-react';
import { ClipboardItem, Snippet } from '../types';
import { hasFormFields, resolveVariables } from '../lib/variables';

interface QuickSearchModalProps {
  open: boolean;
  snippets: Snippet[];
  clipboardItems: ClipboardItem[];
  latestClipboard: string;
  /** When true, renders full-bleed inside the frameless transparent Tauri `quick-search` window. */
  standalone?: boolean;
  onClose: () => void;
  onSelectSnippet: (snippet: Snippet) => void;
  onCopyClip: (content: string) => void;
}

type SearchResult =
  | { kind: 'snippet'; snippet: Snippet }
  | { kind: 'clip'; clip: ClipboardItem };

export const QuickSearchModal: React.FC<QuickSearchModalProps> = ({
  open,
  snippets,
  clipboardItems,
  latestClipboard,
  standalone = false,
  onClose,
  onSelectSnippet,
  onCopyClip,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open || standalone) {
      setQuery('');
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open, standalone]);

  const results = useMemo<SearchResult[]>(() => {
    const q = query.trim().toLowerCase();
    const matchedSnippets = snippets
      .filter(
        (s) =>
          !q ||
          s.title.toLowerCase().includes(q) ||
          s.trigger.toLowerCase().includes(q) ||
          s.content.toLowerCase().includes(q)
      )
      .slice(0, 8)
      .map((snippet): SearchResult => ({ kind: 'snippet', snippet }));

    const matchedClips = clipboardItems
      .filter((c) => !q || c.content.toLowerCase().includes(q))
      .slice(0, q ? 4 : 3)
      .map((clip): SearchResult => ({ kind: 'clip', clip }));

    return [...matchedSnippets, ...matchedClips];
  }, [query, snippets, clipboardItems]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open && !standalone) return null;

  const handleActivate = (item: SearchResult) => {
    if (item.kind === 'snippet') {
      onSelectSnippet(item.snippet);
    } else {
      onCopyClip(item.clip.content);
    }
    if (!standalone) {
      onClose();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (results.length ? (prev + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        results.length ? (prev - 1 + results.length) % results.length : 0
      );
    } else if (e.key === 'Enter' && results[activeIndex]) {
      e.preventDefault();
      handleActivate(results[activeIndex]);
    }
  };

  const panel = (
    <div
      role="dialog"
      aria-modal={!standalone}
      aria-label="Quick search snippets and clipboard"
      onKeyDown={handleKeyDown}
      className={
        standalone
          ? 'flex h-screen w-full flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900'
          : 'w-full max-w-xl overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900'
      }
    >
      {/* Search Bar */}
      <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <Search className="h-4 w-4 shrink-0 text-slate-400" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search triggers, snippets, or clipboard history..."
          className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
        />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close quick search"
          className="flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Results */}
      <div className={standalone ? 'flex-1 overflow-y-auto py-1.5' : 'max-h-80 overflow-y-auto py-1.5'}>
        {results.map((item, idx) => {
          const isSelected = idx === activeIndex;
          if (item.kind === 'snippet') {
            const preview = resolveVariables(item.snippet.content, {
              clipboard: latestClipboard,
            }).text;
            return (
              <button
                key={item.snippet.id}
                type="button"
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => handleActivate(item)}
                className={`flex w-full items-center justify-between gap-4 px-4 py-2.5 text-left transition-colors ${
                  isSelected
                    ? 'bg-blue-50 dark:bg-blue-500/15'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-300 whitespace-nowrap">
                      {item.snippet.trigger}
                    </span>
                    <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.snippet.title}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                    {preview}
                  </p>
                </div>
                <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                  {hasFormFields(item.snippet.content)
                    ? 'Fill-in'
                    : standalone
                      ? 'Paste'
                      : 'Copy'}
                </span>
              </button>
            );
          }

          return (
            <button
              key={item.clip.id}
              type="button"
              onMouseEnter={() => setActiveIndex(idx)}
              onClick={() => handleActivate(item)}
              className={`flex w-full items-center justify-between gap-4 px-4 py-2.5 text-left transition-colors ${
                isSelected
                  ? 'bg-blue-50 dark:bg-blue-500/15'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <Clipboard className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="truncate text-xs text-slate-700 dark:text-slate-300">
                  {item.clip.content}
                </span>
              </div>
              <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                Clipboard
              </span>
            </button>
          );
        })}

        {results.length === 0 && (
          <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No snippets or clipboard items matched &ldquo;{query}&rdquo;.
          </div>
        )}
      </div>

      {/* Footer Hints */}
      <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <CornerDownLeft className="h-3 w-3" /> {standalone ? 'Paste' : 'Select'}
          </span>
          <span>↑↓ Navigate</span>
        </div>
        <span>Esc to close</span>
      </div>
    </div>
  );

  if (standalone) {
    return panel;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/45 px-4 pt-20 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      {panel}
    </div>
  );
};
