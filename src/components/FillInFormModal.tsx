import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { Snippet } from '../types';
import { extractFormFields, resolveVariables } from '../lib/variables';

interface FillInFormModalProps {
  snippet: Snippet | null;
  latestClipboard: string;
  /** When true, renders full-bleed inside the dedicated frameless Tauri `fill-in-form` window. */
  standalone?: boolean;
  onCancel: () => void;
  onSubmit: (resolvedText: string, cursorIndex: number | null, cursorOffset: number) => void;
}

export const FillInFormModal: React.FC<FillInFormModalProps> = ({
  snippet,
  latestClipboard,
  standalone = false,
  onCancel,
  onSubmit,
}) => {
  const fields = useMemo(
    () => (snippet ? extractFormFields(snippet.content) : []),
    [snippet]
  );
  const [values, setValues] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!snippet) return;
    const initial: Record<string, string> = {};
    for (const field of extractFormFields(snippet.content)) {
      initial[field.key] = field.defaultValue;
    }
    setValues(initial);
  }, [snippet]);

  useEffect(() => {
    if (!snippet) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [snippet, onCancel]);

  const preview = useMemo(() => {
    if (!snippet) return { text: '', cursorIndex: null, cursorOffset: 0 };
    return resolveVariables(snippet.content, {
      clipboard: latestClipboard,
      formValues: values,
    });
  }, [snippet, latestClipboard, values]);

  if (!snippet) {
    if (standalone) {
      return (
        <div className="flex h-screen items-center justify-center bg-white text-xs text-slate-500 dark:bg-slate-900 dark:text-slate-400">
          Waiting for snippet trigger...
        </div>
      );
    }
    return null;
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(preview.text, preview.cursorIndex, preview.cursorOffset);
  };

  const formCard = (
    <form
      onSubmit={handleSubmit}
      role="dialog"
      aria-modal={!standalone}
      aria-label={`Fill in ${snippet.title}`}
      className={
        standalone
          ? 'flex h-screen w-full flex-col overflow-hidden border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
          : 'w-full max-w-md overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900'
      }
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
        <div className="min-w-0">
          <h2 className="truncate font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            {snippet.title}
          </h2>
          <p className="font-mono text-xs text-blue-600 dark:text-blue-400">
            {snippet.trigger}
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel form"
          className="flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {fields.map((field, index) => (
          <div key={field.key}>
            <label
              htmlFor={`form-field-${field.key}`}
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {field.label}
            </label>
            <input
              id={`form-field-${field.key}`}
              type="text"
              autoFocus={index === 0}
              value={values[field.key] ?? ''}
              onChange={(e) =>
                setValues((prev) => ({ ...prev, [field.key]: e.target.value }))
              }
              placeholder={field.defaultValue || `Enter ${field.label}`}
              className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        ))}

        <div>
          <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
            Output preview
          </span>
          <div className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
            {preview.text}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-950/60">
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          Enter to paste · Esc to cancel
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            Insert Snippet
          </button>
        </div>
      </div>
    </form>
  );

  if (standalone) {
    return formCard;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 px-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      {formCard}
    </div>
  );
};
