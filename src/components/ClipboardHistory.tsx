import React, { useMemo, useState } from 'react';
import {
  ClipboardPaste,
  Copy,
  FilePlus2,
  Pin,
  PinOff,
  Search,
  Trash2,
} from 'lucide-react';
import { ClipboardItem } from '../types';
import { formatRelativeTime } from '../lib/variables';

interface ClipboardHistoryProps {
  items: ClipboardItem[];
  onAdd: (content: string) => Promise<void>;
  onTogglePin: (id: string, pinned: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClearUnpinned: () => Promise<void>;
  onConvertToSnippet: (content: string) => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

export const ClipboardHistory: React.FC<ClipboardHistoryProps> = ({
  items,
  onAdd,
  onTogglePin,
  onDelete,
  onClearUnpinned,
  onConvertToSnippet,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [newClip, setNewClip] = useState('');
  const [filter, setFilter] = useState<'all' | 'pinned'>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === 'pinned' && item.pinned !== 1) return false;
      if (q && !item.content.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, search, filter]);

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newClip.trim();
    if (!trimmed) return;
    await onAdd(trimmed);
    setNewClip('');
    onNotify('Saved to clipboard history.');
  };

  const handlePasteFromSystem = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        onNotify('System clipboard is empty.', 'error');
        return;
      }
      await onAdd(text);
      onNotify('Imported current system clipboard entry.');
    } catch {
      onNotify('Clipboard read permission was denied by the browser.', 'error');
    }
  };

  const handleCopy = async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      onNotify('Copied clip to system clipboard.');
    } catch {
      onNotify('Clipboard copy blocked by browser.', 'error');
    }
  };

  const pinnedCount = items.filter((i) => i.pinned === 1).length;
  const unpinnedCount = items.filter((i) => i.pinned === 0).length;

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-white px-6 py-6 dark:bg-slate-950">
      <div className="mx-auto w-full max-w-3xl space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Clipboard History
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              <span className="tabular-nums">{pinnedCount} pinned</span>
              <span aria-hidden="true"> · </span>
              <span className="tabular-nums">{unpinnedCount}/100 unpinned</span>
              <span aria-hidden="true"> · </span>
              Reference latest clip with <span className="font-mono text-xs">{'{clipboard}'}</span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePasteFromSystem}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              Capture Clipboard
            </button>
            {unpinnedCount > 0 && (
              <button
                type="button"
                onClick={onClearUnpinned}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:border-red-500/40 dark:hover:bg-red-500/10 dark:hover:text-red-400 whitespace-nowrap"
              >
                Clear Unpinned ({unpinnedCount})
              </button>
            )}
          </div>
        </div>

        {/* Add Clip Form */}
        <form onSubmit={handleManualAdd} className="flex gap-2">
          <input
            type="text"
            value={newClip}
            onChange={(e) => setNewClip(e.target.value)}
            placeholder="Save a note, URL, or Unicode text to clipboard history..."
            className="flex-1 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={!newClip.trim()}
            className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            Save Clip
          </button>
        </form>

        {/* Search & Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter clipboard entries..."
              className="w-full rounded-md border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                filter === 'all'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setFilter('pinned')}
              className={`rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                filter === 'pinned'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Pinned
            </button>
          </div>
        </div>

        {/* Entries List */}
        <div className="divide-y divide-slate-200 rounded-md border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="flex items-start justify-between gap-4 px-4 py-3 transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-900/60"
            >
              <div className="min-w-0 flex-1">
                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                  {item.content}
                </p>
                <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  {item.pinned === 1 && (
                    <>
                      <span className="font-medium text-blue-600 dark:text-blue-400">Pinned</span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span className="tabular-nums">{item.content.length} chars</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatRelativeTime(item.created_at)}</span>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopy(item.content)}
                  title="Copy to clipboard"
                  aria-label="Copy to clipboard"
                  className="flex h-8 w-8 items-center justify-center rounded text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onTogglePin(item.id, item.pinned !== 1)}
                  title={item.pinned === 1 ? 'Unpin' : 'Pin'}
                  aria-label={item.pinned === 1 ? 'Unpin clip' : 'Pin clip'}
                  className={`flex h-8 w-8 items-center justify-center rounded transition-colors ${
                    item.pinned === 1
                      ? 'text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-500/15'
                      : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                  }`}
                >
                  {item.pinned === 1 ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => onConvertToSnippet(item.content)}
                  title="Save as snippet"
                  aria-label="Convert clip to snippet"
                  className="flex h-8 w-8 items-center justify-center rounded text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  <FilePlus2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(item.id)}
                  title="Delete clip"
                  aria-label="Delete clip"
                  className="flex h-8 w-8 items-center justify-center rounded text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-500/10 dark:hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}

          {filtered.length === 0 && (
            <div className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No clipboard entries match your current filter.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
