import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  CopyPlus,
  FlaskConical,
  Save,
  Trash2,
} from 'lucide-react';
import { Folder, Snippet } from '../types';
import { VARIABLE_HELPERS } from '../lib/config';
import { resolveVariables } from '../lib/variables';

interface SnippetEditorProps {
  snippet: Snippet | null;
  folders: Folder[];
  latestClipboard: string;
  onSave: (draft: {
    id?: string;
    folder_id: string;
    title: string;
    trigger: string;
    content: string;
  }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onDuplicate: (snippet: Snippet) => Promise<void>;
  onTestInPlayground: (trigger: string) => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

export const SnippetEditor: React.FC<SnippetEditorProps> = ({
  snippet,
  folders,
  latestClipboard,
  onSave,
  onDelete,
  onDuplicate,
  onTestInPlayground,
  onNotify,
}) => {
  const [title, setTitle] = useState('');
  const [trigger, setTrigger] = useState('');
  const [folderId, setFolderId] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (snippet) {
      setTitle(snippet.title);
      setTrigger(snippet.trigger);
      setFolderId(snippet.folder_id);
      setContent(snippet.content);
      setError(null);
    } else {
      setTitle('');
      setTrigger('');
      setFolderId(folders[0]?.id ?? '');
      setContent('');
      setError(null);
    }
  }, [snippet, folders]);

  const isDirty = useMemo(() => {
    if (!snippet) {
      return Boolean(title.trim() || trigger.trim() || content.trim());
    }
    return (
      title !== snippet.title ||
      trigger !== snippet.trigger ||
      folderId !== snippet.folder_id ||
      content !== snippet.content
    );
  }, [snippet, title, trigger, folderId, content]);

  const preview = useMemo(() => {
    if (!content) return '';
    return resolveVariables(content, { clipboard: latestClipboard }).text;
  }, [content, latestClipboard]);

  const insertToken = (token: string) => {
    const el = textareaRef.current;
    if (!el) {
      setContent((prev) => `${prev}${token}`);
      return;
    }
    const start = el.selectionStart ?? content.length;
    const end = el.selectionEnd ?? content.length;
    const updated = `${content.slice(0, start)}${token}${content.slice(end)}`;
    setContent(updated);
    requestAnimationFrame(() => {
      el.focus();
      const nextPos = start + token.length;
      el.setSelectionRange(nextPos, nextPos);
    });
  };

  const handleSave = async () => {
    setError(null);
    const trimmedTrigger = trigger.trim();
    if (!trimmedTrigger) {
      setError('Trigger abbreviation is required (for example: ;sig).');
      return;
    }
    if (!folderId) {
      setError('Select a folder for this snippet.');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        id: snippet?.id,
        folder_id: folderId,
        title: title.trim() || 'Untitled Snippet',
        trigger: trimmedTrigger,
        content,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to save snippet.';
      setError(message);
    } finally {
      setSaving(false);
    }
  };

  const handleCopyPreview = async () => {
    if (!preview) return;
    try {
      await navigator.clipboard.writeText(preview);
      setCopied(true);
      onNotify('Expanded snippet copied to clipboard.');
      setTimeout(() => setCopied(false), 1600);
    } catch {
      onNotify('Clipboard access blocked by browser.', 'error');
    }
  };

  if (!snippet && !isDirty && folders.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-sm text-slate-500 dark:text-slate-400">
        Create a folder in the sidebar to begin writing snippets.
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-white dark:bg-slate-950">
      {/* Editor Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-3 dark:border-slate-800">
        <div className="flex min-w-0 items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
            {snippet ? 'Editing Snippet' : 'New Snippet'}
          </span>
          {snippet && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums whitespace-nowrap">
                {snippet.usage_count} {snippet.usage_count === 1 ? 'expansion' : 'expansions'}
              </span>
            </>
          )}
          {isDirty && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-amber-600 dark:text-amber-400 whitespace-nowrap">
                Unsaved changes
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {snippet && (
            <>
              <button
                type="button"
                onClick={() => onTestInPlayground(snippet.trigger)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <FlaskConical className="h-3.5 w-3.5" />
                Test
              </button>
              <button
                type="button"
                onClick={() => onDuplicate(snippet)}
                title="Duplicate snippet"
                aria-label="Duplicate snippet"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <CopyPlus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDelete(snippet.id)}
                title="Delete snippet"
                aria-label="Delete snippet"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:border-red-500/40 dark:hover:bg-red-500/10 dark:hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || (!isDirty && Boolean(snippet))}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-slate-950"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>

      {/* Editor Body */}
      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="mx-auto max-w-2xl space-y-5">
          {error && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300"
            >
              {error}
            </div>
          )}

          {/* Title */}
          <div>
            <label
              htmlFor="snippet-title"
              className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Title
            </label>
            <input
              id="snippet-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Client Follow-up Email"
              className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-display text-lg font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Trigger + Folder */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="snippet-trigger"
                className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Trigger abbreviation
              </label>
              <input
                id="snippet-trigger"
                type="text"
                value={trigger}
                onChange={(e) => setTrigger(e.target.value)}
                placeholder=";sig"
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-blue-700 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-800 dark:bg-slate-900 dark:text-blue-300"
              />
            </div>

            <div>
              <label
                htmlFor="snippet-folder"
                className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Folder
              </label>
              <select
                id="snippet-folder"
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
              >
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Variable Helper Bar + Content */}
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="snippet-content"
                className="text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Expansion content
              </label>
              <div className="flex flex-wrap items-center gap-1">
                {VARIABLE_HELPERS.map((helper) => (
                  <button
                    key={helper.token}
                    type="button"
                    onClick={() => insertToken(helper.token)}
                    title={helper.hint}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-600 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-blue-500/50 dark:hover:bg-blue-500/15 dark:hover:text-blue-300 whitespace-nowrap shrink-0"
                  >
                    {helper.label}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              ref={textareaRef}
              id="snippet-content"
              rows={8}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write English or Bangla Unicode text, e.g.: আসসালামু আলাইকুম {form:নাম}, আজ {date} তারিখে..."
              className="w-full resize-y rounded-md border border-slate-200 bg-white px-3.5 py-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
            />
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              Supports UTF-8 Bangla Unicode, <span className="font-mono">{'{date+7d}'}</span>,{' '}
              <span className="font-mono">{'{form:Label:Default}'}</span>, and{' '}
              <span className="font-mono">{'{cursor}'}</span> positioning.
            </p>
          </div>

          {/* Live Expanded Preview */}
          <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Live preview
              </span>
              <button
                type="button"
                onClick={handleCopyPreview}
                disabled={!preview}
                className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 whitespace-nowrap"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy preview'}
              </button>
            </div>
            <div className="min-h-[84px] whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-200">
              {preview || (
                <span className="text-slate-400 dark:text-slate-500">
                  Resolved snippet output will appear here as you type.
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
