import React, { useRef, useState } from 'react';
import { Eraser, PauseCircle, RotateCcw } from 'lucide-react';
import { AppSettings, Snippet } from '../types';
import { ROLLING_BUFFER_LENGTH } from '../lib/config';
import { hasFormFields, resolveVariables } from '../lib/variables';

interface ExpansionPlaygroundProps {
  snippets: Snippet[];
  settings: AppSettings;
  latestClipboard: string;
  suggestedTrigger: string | null;
  onClearSuggestion: () => void;
  onRequestForm: (snippet: Snippet, onComplete: (resolved: string, cursorOffset: number | null) => void) => void;
  onExpansionRecorded: (snippet: Snippet, expandedLength: number) => Promise<void>;
}

const RESET_KEYS = new Set([
  'Enter',
  'Tab',
  'Escape',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
]);

export const ExpansionPlayground: React.FC<ExpansionPlaygroundProps> = ({
  snippets,
  settings,
  latestClipboard,
  suggestedTrigger,
  onClearSuggestion,
  onRequestForm,
  onExpansionRecorded,
}) => {
  const [text, setText] = useState('');
  const [buffer, setBuffer] = useState('');
  const [lastExpanded, setLastExpanded] = useState<{
    trigger: string;
    title: string;
    charsSaved: number;
  } | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const applyExpansion = (
    snippet: Snippet,
    startIndex: number,
    endIndex: number,
    expandedText: string,
    cursorIndex: number | null
  ) => {
    setText((current) => {
      const next = `${current.slice(0, startIndex)}${expandedText}${current.slice(endIndex)}`;
      const nextCaret =
        cursorIndex !== null ? startIndex + cursorIndex : startIndex + expandedText.length;
      requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(nextCaret, nextCaret);
        }
      });
      return next;
    });
    const charsSaved = Math.max(0, expandedText.length - snippet.trigger.length);
    setLastExpanded({
      trigger: snippet.trigger,
      title: snippet.title,
      charsSaved,
    });
    setBuffer('');
    void onExpansionRecorded(snippet, expandedText.length);
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextValue = e.target.value;
    const caret = e.target.selectionStart ?? nextValue.length;
    setText(nextValue);

    if (settings.is_paused) {
      return;
    }

    const beforeCaret = nextValue.slice(0, caret);
    const rolling = beforeCaret.slice(-ROLLING_BUFFER_LENGTH);
    setBuffer(rolling);

    const matched = snippets.find(
      (s) => s.trigger && rolling.endsWith(s.trigger)
    );
    if (!matched) return;

    const triggerStart = caret - matched.trigger.length;

    if (hasFormFields(matched.content)) {
      onRequestForm(matched, (resolved, cursorOffset) => {
        applyExpansion(matched, triggerStart, caret, resolved, cursorOffset);
      });
      return;
    }

    const result = resolveVariables(matched.content, {
      clipboard: latestClipboard,
    });
    applyExpansion(matched, triggerStart, caret, result.text, result.cursorIndex);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (RESET_KEYS.has(e.key)) {
      setBuffer('');
    }
  };

  const handleInsertSample = (trigger: string) => {
    onClearSuggestion();
    const el = textareaRef.current;
    const insertion = text && !text.endsWith(' ') && !text.endsWith('\n') ? ` ${trigger}` : trigger;
    const nextValue = `${text}${insertion}`;
    setText(nextValue);
    setBuffer(nextValue.slice(-ROLLING_BUFFER_LENGTH));

    const matched = snippets.find((s) => s.trigger === trigger);
    if (!matched || settings.is_paused) {
      requestAnimationFrame(() => el?.focus());
      return;
    }
    const triggerStart = nextValue.length - trigger.length;
    if (hasFormFields(matched.content)) {
      onRequestForm(matched, (resolved, cursorOffset) => {
        applyExpansion(matched, triggerStart, nextValue.length, resolved, cursorOffset);
      });
    } else {
      const result = resolveVariables(matched.content, { clipboard: latestClipboard });
      applyExpansion(matched, triggerStart, nextValue.length, result.text, result.cursorIndex);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-white px-6 py-6 dark:bg-slate-950">
      <div className="mx-auto w-full max-w-3xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Live Expansion Playground
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Test the 32-character rolling buffer, dynamic variables, fill-in forms, and Unicode Bangla expansion directly in your browser.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setText('');
                setBuffer('');
                setLastExpanded(null);
                textareaRef.current?.focus();
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Eraser className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>
        </div>

        {settings.is_paused && (
          <div className="flex items-center gap-2.5 rounded-md border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
            <PauseCircle className="h-4 w-4 shrink-0" />
            <span>
              Expansion is currently paused. Click &ldquo;Resume Expansion&rdquo; in the sidebar to activate triggers.
            </span>
          </div>
        )}

        {suggestedTrigger && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-800 dark:border-blue-500/40 dark:bg-blue-500/10 dark:text-blue-200">
            <span>
              Type <span className="font-mono font-semibold">{suggestedTrigger}</span> in the editor below to test it live.
            </span>
            <button
              type="button"
              onClick={() => handleInsertSample(suggestedTrigger)}
              className="rounded bg-blue-600 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap"
            >
              Expand Now
            </button>
          </div>
        )}

        {/* Sandbox Editor */}
        <div>
          <textarea
            ref={textareaRef}
            rows={10}
            value={text}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onClick={() => setBuffer('')}
            placeholder="Start typing here... Try ;sig, ;meet, ;bn, ;now, or any snippet trigger you created."
            className="w-full rounded-md border border-slate-200 bg-slate-50/70 px-4 py-3.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:focus:bg-slate-900"
          />

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex min-w-0 items-center gap-2">
              <span className="whitespace-nowrap">Rolling buffer:</span>
              <code className="truncate rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-300 max-w-[260px]">
                {buffer || '(empty)'}
              </code>
              <span className="tabular-nums whitespace-nowrap">
                {buffer.length}/{ROLLING_BUFFER_LENGTH}
              </span>
            </div>

            {lastExpanded && (
              <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                <RotateCcw className="h-3 w-3" />
                <span>
                  Expanded <strong className="font-mono">{lastExpanded.trigger}</strong> · saved{' '}
                  {lastExpanded.charsSaved} chars
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Trigger Quick Reference Table */}
        <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
          <h2 className="mb-3 text-xs font-semibold text-slate-600 dark:text-slate-400">
            Available Triggers — click any row to test immediately
          </h2>
          <div className="divide-y divide-slate-200 rounded-md border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {snippets.map((snippet) => (
              <button
                key={snippet.id}
                type="button"
                onClick={() => handleInsertSample(snippet.trigger)}
                className="flex w-full items-center justify-between gap-4 px-4 py-2.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-900"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="w-20 shrink-0 font-mono text-xs font-semibold text-blue-700 dark:text-blue-300">
                    {snippet.trigger}
                  </span>
                  <span className="truncate text-sm text-slate-800 dark:text-slate-200">
                    {snippet.title}
                  </span>
                </div>
                <span className="text-xs text-slate-400 tabular-nums whitespace-nowrap shrink-0 dark:text-slate-500">
                  {hasFormFields(snippet.content) ? 'Fill-in form' : `${snippet.usage_count} uses`}
                </span>
              </button>
            ))}
            {snippets.length === 0 && (
              <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No snippets available yet. Create one in All Snippets.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
