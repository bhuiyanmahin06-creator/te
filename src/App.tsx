import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Menu, Plus, Search, X } from 'lucide-react';
import {
  AppSettings,
  BackupPayload,
  ClipboardItem,
  Folder,
  NavSection,
  Snippet,
} from './types';
import {
  DEFAULT_SETTINGS,
  addClipboardItem,
  clearUnpinnedClipboard,
  createFolder,
  deleteClipboardItem,
  deleteFolder,
  deleteSnippet,
  exportBackup,
  importBackup,
  initDatabase,
  listClipboardHistory,
  listFolders,
  listSnippets,
  loadSettings,
  recordSnippetExpansion,
  resetToDefaults,
  saveSettings,
  togglePinClipboard,
  upsertSnippet,
} from './lib/db';
import { hasFormFields, resolveVariables, resolveVariablesAsync } from './lib/variables';
import {
  FillInFormPayload,
  WindowLabel,
  captureActiveWindow,
  computeCursorOffset,
  emitEngineEvent,
  getCurrentWindowLabel,
  hideCurrentWindow,
  injectTextToTarget,
  listenEngineEvent,
  registerGlobalQuickSearchShortcut,
  showSecondaryWindow,
  subscribeToEngineEvents,
  syncSnippetsToEngine,
} from './lib/engine';
import { Sidebar } from './components/Sidebar';
import { SnippetEditor } from './components/SnippetEditor';
import { ExpansionPlayground } from './components/ExpansionPlayground';
import { ClipboardHistory } from './components/ClipboardHistory';
import { StatsDashboard } from './components/StatsDashboard';
import { SettingsView } from './components/SettingsView';
import { QuickSearchModal } from './components/QuickSearchModal';
import { FillInFormModal } from './components/FillInFormModal';
import { LicenseModal } from './components/LicenseModal';
import { FREE_TRIAL_LIMIT } from './lib/config';

interface PendingFormState {
  snippet: Snippet;
  onComplete: (resolved: string, cursorOffset: number | null) => void;
}

export function App() {
  const [windowLabel, setWindowLabel] = useState<WindowLabel>('main');
  const [loading, setLoading] = useState(true);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [snippets, setSnippets] = useState<Snippet[]>([]);
  const [clipboardItems, setClipboardItems] = useState<ClipboardItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [standaloneFormSnippet, setStandaloneFormSnippet] = useState<Snippet | null>(null);
  const [standaloneClipboard, setStandaloneClipboard] = useState('');

  const [activeSection, setActiveSection] = useState<NavSection>('snippets');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [selectedSnippetId, setSelectedSnippetId] = useState<string | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestedTrigger, setSuggestedTrigger] = useState<string | null>(null);

  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [licenseOpen, setLicenseOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileEditorOpen, setMobileEditorOpen] = useState(false);
  const [pendingForm, setPendingForm] = useState<PendingFormState | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: 'info' | 'error' } | null>(null);

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return document.documentElement.classList.contains('dark');
  });

  const notify = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    setToast({ message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const reloadAll = useCallback(async () => {
    const [f, s, c, st] = await Promise.all([
      listFolders(),
      listSnippets(),
      listClipboardHistory(),
      loadSettings(),
    ]);
    setFolders(f);
    setSnippets(s);
    setClipboardItems(c);
    setSettings(st);
    setSelectedSnippetId((current) => {
      if (current && s.some((item) => item.id === current)) return current;
      return s[0]?.id ?? null;
    });
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const label = await getCurrentWindowLabel();
      if (!active) return;
      setWindowLabel(label);
      await initDatabase();
      if (!active) return;
      await reloadAll();
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [reloadAll]);

  // Listen for payload updates inside standalone secondary windows.
  useEffect(() => {
    if (windowLabel === 'main') return;
    let disposed = false;
    const unlisteners: Array<() => void> = [];

    if (windowLabel === 'fill-in-form') {
      void listenEngineEvent<FillInFormPayload>('fill-in-form-payload', (payload) => {
        setStandaloneFormSnippet(payload.snippet);
        setStandaloneClipboard(payload.latestClipboard);
      }).then((fn) => {
        if (disposed) fn();
        else unlisteners.push(fn);
      });
    }

    if (windowLabel === 'quick-search') {
      void listenEngineEvent('quick-search-refresh', () => {
        void reloadAll();
      }).then((fn) => {
        if (disposed) fn();
        else unlisteners.push(fn);
      });
    }

    return () => {
      disposed = true;
      for (const fn of unlisteners) fn();
    };
  }, [windowLabel, reloadAll]);

  // Sync snippets and pause state to the Tauri keyboard hook engine whenever they change (main window only).
  useEffect(() => {
    if (loading || windowLabel !== 'main') return;
    const trialLimitReached =
      !settings.is_licensed && settings.trial_count >= FREE_TRIAL_LIMIT;
    void syncSnippetsToEngine(snippets, settings.is_paused || trialLimitReached);
  }, [
    loading,
    windowLabel,
    snippets,
    settings.is_paused,
    settings.is_licensed,
    settings.trial_count,
  ]);

  // Register customizable global shortcut (default Ctrl+Shift+Space) via tauri-plugin-global-shortcut.
  useEffect(() => {
    if (loading || windowLabel !== 'main') return;
    let disposed = false;
    let unregister: (() => void) | null = null;

    void registerGlobalQuickSearchShortcut(settings.hotkey, () => {
      void (async () => {
        await captureActiveWindow();
        const opened = await showSecondaryWindow('quick-search', {
          name: 'quick-search-refresh',
          payload: null,
        });
        if (!opened) {
          setQuickSearchOpen(true);
        }
      })();
    }).then((fn) => {
      if (disposed) fn();
      else unregister = fn;
    });

    return () => {
      disposed = true;
      unregister?.();
    };
  }, [loading, windowLabel, settings.hotkey]);

  const latestClipboardRef = useRef('');
  useEffect(() => {
    latestClipboardRef.current = clipboardItems[0]?.content ?? '';
  }, [clipboardItems]);

  // Listen for native Rust events (`trigger-matched` and `clipboard-changed`) on the main window.
  useEffect(() => {
    if (loading || windowLabel !== 'main') return;
    let disposed = false;
    let cleanup: (() => void) | null = null;

    void subscribeToEngineEvents({
      onTriggerMatched: (matchedSnippet) => {
        if (hasFormFields(matchedSnippet.content)) {
          void (async () => {
            const payload: FillInFormPayload = {
              snippet: matchedSnippet,
              latestClipboard: latestClipboardRef.current,
            };
            const openedWindow = await showSecondaryWindow('fill-in-form', {
              name: 'fill-in-form-payload',
              payload,
            });
            if (!openedWindow) {
              setPendingForm({
                snippet: matchedSnippet,
                onComplete: async (resolved, cursorIdx) => {
                  const offset = computeCursorOffset(resolved, cursorIdx);
                  await injectTextToTarget(resolved, offset, true);
                  await recordSnippetExpansion(
                    matchedSnippet.id,
                    Math.max(0, resolved.length - matchedSnippet.trigger.length)
                  );
                  await reloadAll();
                },
              });
            }
          })();
        } else {
          void (async () => {
            const result = await resolveVariablesAsync(matchedSnippet.content, {
              clipboard: latestClipboardRef.current,
            });
            await injectTextToTarget(result.text, result.cursorOffset, false);
            await recordSnippetExpansion(
              matchedSnippet.id,
              Math.max(0, result.text.length - matchedSnippet.trigger.length)
            );
            await reloadAll();
          })();
        }
      },
      onClipboardChanged: (payload) => {
        void (async () => {
          if (!payload.content.trim()) return;
          await addClipboardItem(payload.content);
          await reloadAll();
        })();
      },
    }).then((unlisten) => {
      if (disposed) {
        unlisten();
      } else {
        cleanup = unlisten;
      }
    });

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [loading, windowLabel, reloadAll]);

  // Reload main window data after a secondary window records an expansion,
  // and sync Pause/Resume state toggled from the native System Tray.
  useEffect(() => {
    if (loading || windowLabel !== 'main') return;
    let disposed = false;
    const unlisteners: Array<() => void> = [];

    void listenEngineEvent('data-updated', () => {
      void reloadAll();
    }).then((fn) => {
      if (disposed) fn();
      else unlisteners.push(fn);
    });

    void listenEngineEvent<boolean>('expansion-paused-changed', (paused) => {
      setSettings((prev) => {
        const next = { ...prev, is_paused: paused };
        void saveSettings(next);
        return next;
      });
    }).then((fn) => {
      if (disposed) fn();
      else unlisteners.push(fn);
    });

    return () => {
      disposed = true;
      for (const fn of unlisteners) fn();
    };
  }, [loading, windowLabel, reloadAll]);

  // In-window Quick Search shortcut fallback for the browser preview.
  useEffect(() => {
    if (windowLabel !== 'main') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if ((mod && e.key.toLowerCase() === 'k') || (mod && e.shiftKey && e.code === 'Space')) {
        e.preventDefault();
        setQuickSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [windowLabel]);

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      try {
        localStorage.setItem('typeflow_theme', next ? 'dark' : 'light');
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  };

  const snippetCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of snippets) {
      counts[s.folder_id] = (counts[s.folder_id] ?? 0) + 1;
    }
    return counts;
  }, [snippets]);

  const filteredSnippets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return snippets.filter((s) => {
      if (selectedFolderId && s.folder_id !== selectedFolderId) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.trigger.toLowerCase().includes(q) ||
        s.content.toLowerCase().includes(q)
      );
    });
  }, [snippets, selectedFolderId, searchQuery]);

  const activeSnippet = useMemo(() => {
    if (isCreatingNew) return null;
    return snippets.find((s) => s.id === selectedSnippetId) ?? null;
  }, [snippets, selectedSnippetId, isCreatingNew]);

  const latestClipboard = clipboardItems[0]?.content ?? '';

  const activeFolderName = useMemo(() => {
    if (!selectedFolderId) return 'All Snippets';
    return folders.find((f) => f.id === selectedFolderId)?.name ?? 'All Snippets';
  }, [folders, selectedFolderId]);

  // --- Handlers ---
  const handleUpdateSettings = async (next: AppSettings) => {
    setSettings(next);
    await saveSettings(next);
  };

  const handleTogglePause = async () => {
    const next = { ...settings, is_paused: !settings.is_paused };
    await handleUpdateSettings(next);
    notify(next.is_paused ? 'Expansion paused.' : 'Expansion resumed.');
  };

  const handleCreateFolder = async (name: string, color: string) => {
    const created = await createFolder(name, color);
    setFolders((prev) => [...prev, created]);
    notify(`Created folder "${created.name}".`);
  };

  const handleDeleteFolder = async (folderId: string) => {
    await deleteFolder(folderId);
    if (selectedFolderId === folderId) setSelectedFolderId(null);
    await reloadAll();
    notify('Folder deleted.');
  };

  const handleSaveSnippet = async (draft: {
    id?: string;
    folder_id: string;
    title: string;
    trigger: string;
    content: string;
  }) => {
    const existing = draft.id ? snippets.find((s) => s.id === draft.id) : undefined;
    const saved = await upsertSnippet({
      ...draft,
      usage_count: existing?.usage_count ?? 0,
      created_at: existing?.created_at ?? Date.now(),
    });
    await reloadAll();
    setIsCreatingNew(false);
    setSelectedSnippetId(saved.id);
    notify(existing ? 'Snippet updated.' : 'Snippet created.');
  };

  const handleDeleteSnippet = async (id: string) => {
    await deleteSnippet(id);
    await reloadAll();
    setIsCreatingNew(false);
    notify('Snippet deleted.');
  };

  const handleDuplicateSnippet = async (snippet: Snippet) => {
    let suffix = 2;
    let candidate = `${snippet.trigger}${suffix}`;
    while (snippets.some((s) => s.trigger.toLowerCase() === candidate.toLowerCase())) {
      suffix += 1;
      candidate = `${snippet.trigger}${suffix}`;
    }
    const copy = await upsertSnippet({
      folder_id: snippet.folder_id,
      title: `${snippet.title} (Copy)`,
      trigger: candidate,
      content: snippet.content,
      usage_count: 0,
    });
    await reloadAll();
    setIsCreatingNew(false);
    setSelectedSnippetId(copy.id);
    notify(`Duplicated as "${copy.trigger}".`);
  };

  const handleExpansionRecorded = async (snippet: Snippet, expandedLength: number) => {
    const charsSaved = Math.max(0, expandedLength - snippet.trigger.length);
    await recordSnippetExpansion(snippet.id, charsSaved);
    await reloadAll();
  };

  const handleQuickSearchSnippet = async (snippet: Snippet) => {
    if (hasFormFields(snippet.content)) {
      setPendingForm({
        snippet,
        onComplete: async (resolved) => {
          try {
            await navigator.clipboard.writeText(resolved);
            notify(`Copied "${snippet.title}" to clipboard.`);
          } catch {
            notify('Prepared snippet. Clipboard permission blocked.', 'error');
          }
          await handleExpansionRecorded(snippet, resolved.length);
        },
      });
      return;
    }
    const resolved = resolveVariables(snippet.content, { clipboard: latestClipboard }).text;
    try {
      await navigator.clipboard.writeText(resolved);
      notify(`Copied "${snippet.trigger}" expansion to clipboard.`);
    } catch {
      notify('Clipboard copy blocked by browser.', 'error');
    }
    await handleExpansionRecorded(snippet, resolved.length);
  };

  const handleCopyClip = async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      notify('Copied clip to clipboard.');
    } catch {
      notify('Clipboard copy blocked by browser.', 'error');
    }
  };

  const handleConvertClipToSnippet = async (content: string) => {
    const folderId = selectedFolderId ?? folders[0]?.id;
    if (!folderId) return;
    let suffix = 1;
    let trigger = `;clip${suffix}`;
    while (snippets.some((s) => s.trigger.toLowerCase() === trigger)) {
      suffix += 1;
      trigger = `;clip${suffix}`;
    }
    const created = await upsertSnippet({
      folder_id: folderId,
      title: content.slice(0, 32).replace(/\n/g, ' ').trim() || 'Clipboard Snippet',
      trigger,
      content,
    });
    await reloadAll();
    setActiveSection('snippets');
    setSelectedFolderId(null);
    setIsCreatingNew(false);
    setSelectedSnippetId(created.id);
    notify(`Saved clip as snippet "${created.trigger}".`);
  };

  const handleImportBackup = async (payload: BackupPayload) => {
    await importBackup(payload);
    await reloadAll();
  };

  const handleResetDefaults = async () => {
    await resetToDefaults();
    await reloadAll();
    notify('Workspace reset to default sample snippets.');
  };

  const handleResetStats = async () => {
    await handleUpdateSettings({ ...settings, total_chars_saved: 0, trial_count: 0 });
    notify('Analytics counters reset.');
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 text-sm text-slate-500 dark:bg-slate-950 dark:text-slate-400">
        Loading workspace...
      </div>
    );
  }

  // Dedicated Tauri frameless secondary window: fill-in-form
  if (windowLabel === 'fill-in-form') {
    return (
      <FillInFormModal
        standalone
        snippet={standaloneFormSnippet}
        latestClipboard={standaloneClipboard || latestClipboard}
        onCancel={() => {
          setStandaloneFormSnippet(null);
          void hideCurrentWindow();
        }}
        onSubmit={(resolved, _cursorIdx, cursorOffset) => {
          const targetSnippet = standaloneFormSnippet;
          setStandaloneFormSnippet(null);
          void (async () => {
            await hideCurrentWindow();
            await injectTextToTarget(resolved, cursorOffset, true);
            if (targetSnippet) {
              await recordSnippetExpansion(
                targetSnippet.id,
                Math.max(0, resolved.length - targetSnippet.trigger.length)
              );
              await emitEngineEvent('data-updated');
            }
          })();
        }}
      />
    );
  }

  // Dedicated Tauri frameless secondary window: quick-search
  if (windowLabel === 'quick-search') {
    return (
      <QuickSearchModal
        standalone
        open
        snippets={snippets}
        clipboardItems={clipboardItems}
        latestClipboard={latestClipboard}
        onClose={() => {
          void hideCurrentWindow();
        }}
        onSelectSnippet={(snippet) => {
          void (async () => {
            await hideCurrentWindow();
            if (hasFormFields(snippet.content)) {
              await showSecondaryWindow('fill-in-form', {
                name: 'fill-in-form-payload',
                payload: { snippet, latestClipboard } satisfies FillInFormPayload,
              });
              return;
            }
            const result = await resolveVariablesAsync(snippet.content, {
              clipboard: latestClipboard,
            });
            await injectTextToTarget(result.text, result.cursorOffset, true);
            await recordSnippetExpansion(
              snippet.id,
              Math.max(0, result.text.length - snippet.trigger.length)
            );
            await emitEngineEvent('data-updated');
          })();
        }}
        onCopyClip={(content) => {
          void (async () => {
            await hideCurrentWindow();
            await injectTextToTarget(content, 0, true);
          })();
        }}
      />
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <div className="hidden md:flex">
        <Sidebar
          activeSection={activeSection}
          selectedFolderId={selectedFolderId}
          folders={folders}
          snippetCounts={snippetCounts}
          totalSnippets={snippets.length}
          clipboardCount={clipboardItems.length}
          settings={settings}
          isDark={isDark}
          onSelectSection={setActiveSection}
          onSelectFolder={setSelectedFolderId}
          onCreateFolder={handleCreateFolder}
          onDeleteFolder={handleDeleteFolder}
          onOpenQuickSearch={() => setQuickSearchOpen(true)}
          onTogglePause={handleTogglePause}
          onToggleTheme={toggleTheme}
          onOpenLicense={() => setLicenseOpen(true)}
        />
      </div>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 flex bg-slate-950/50 md:hidden"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div className="relative h-full">
            <Sidebar
              activeSection={activeSection}
              selectedFolderId={selectedFolderId}
              folders={folders}
              snippetCounts={snippetCounts}
              totalSnippets={snippets.length}
              clipboardCount={clipboardItems.length}
              settings={settings}
              isDark={isDark}
              onSelectSection={setActiveSection}
              onSelectFolder={setSelectedFolderId}
              onCreateFolder={handleCreateFolder}
              onDeleteFolder={handleDeleteFolder}
              onOpenQuickSearch={() => setQuickSearchOpen(true)}
              onTogglePause={handleTogglePause}
              onToggleTheme={toggleTheme}
              onOpenLicense={() => setLicenseOpen(true)}
              onCloseMobile={() => setMobileMenuOpen(false)}
            />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-md bg-white/90 text-slate-700 shadow dark:bg-slate-800 dark:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Mobile Header */}
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 md:hidden dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation"
            className="flex h-8 w-8 items-center justify-center rounded text-slate-600 dark:text-slate-300"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
            TypeFlow
          </span>
          <button
            type="button"
            onClick={() => setQuickSearchOpen(true)}
            aria-label="Open quick search"
            className="flex h-8 w-8 items-center justify-center rounded text-slate-600 dark:text-slate-300"
          >
            <Search className="h-4 w-4" />
          </button>
        </header>

        {activeSection === 'snippets' && (
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {/* Snippet List Pane */}
            <section
              className={`w-full shrink-0 flex-col border-r border-slate-200 bg-white sm:flex sm:w-80 lg:w-96 dark:border-slate-800 dark:bg-slate-950 ${
                mobileEditorOpen ? 'hidden' : 'flex'
              }`}
            >
              <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
                <div className="flex min-w-0 items-center gap-2">
                  <h1 className="truncate font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {activeFolderName}
                  </h1>
                  <span className="font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
                    {filteredSnippets.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsCreatingNew(true);
                    setSelectedSnippetId(null);
                    setMobileEditorOpen(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New
                </button>
              </div>

              <div className="border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search title, trigger, or content..."
                    className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:focus:bg-slate-900"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredSnippets.map((item) => {
                  const isActive = !isCreatingNew && item.id === selectedSnippetId;
                  const folder = folders.find((f) => f.id === item.folder_id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setIsCreatingNew(false);
                        setSelectedSnippetId(item.id);
                        setMobileEditorOpen(true);
                      }}
                      className={`flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors ${
                        isActive
                          ? 'bg-blue-50/80 dark:bg-blue-500/10'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-900/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`truncate text-sm font-medium ${
                            isActive
                              ? 'text-blue-900 dark:text-blue-200'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {item.title}
                        </span>
                        <span className="font-mono text-xs font-medium text-blue-700 dark:text-blue-300 shrink-0">
                          {item.trigger}
                        </span>
                      </div>
                      <p className="line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                        {item.content.replace(/\n/g, ' ')}
                      </p>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                        {folder && (
                          <>
                            <span
                              className="h-2 w-2 rounded-[2px] shrink-0"
                              style={{ backgroundColor: folder.color }}
                              aria-hidden="true"
                            />
                            <span className="truncate">{folder.name}</span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span className="tabular-nums whitespace-nowrap">
                          {item.usage_count} uses
                        </span>
                      </div>
                    </button>
                  );
                })}

                {filteredSnippets.length === 0 && (
                  <div className="px-4 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    No snippets found. Try another search or create a new snippet.
                  </div>
                )}
              </div>
            </section>

            {/* Snippet Editor Pane */}
            <section
              className={`min-w-0 flex-1 flex-col sm:flex ${
                mobileEditorOpen ? 'flex' : 'hidden'
              }`}
            >
              <div className="flex items-center border-b border-slate-200 bg-slate-50 px-4 py-2 sm:hidden dark:border-slate-800 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setMobileEditorOpen(false)}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400"
                >
                  &larr; Back to snippets
                </button>
              </div>
              <div className="min-h-0 flex-1">
                <SnippetEditor
                  snippet={activeSnippet}
                  folders={folders}
                  latestClipboard={latestClipboard}
                  onSave={handleSaveSnippet}
                  onDelete={async (id) => {
                    await handleDeleteSnippet(id);
                    setMobileEditorOpen(false);
                  }}
                  onDuplicate={handleDuplicateSnippet}
                  onTestInPlayground={(trigger) => {
                    setSuggestedTrigger(trigger);
                    setMobileEditorOpen(false);
                    setActiveSection('playground');
                  }}
                  onNotify={notify}
                />
              </div>
            </section>
          </div>
        )}

        {activeSection === 'playground' && (
          <ExpansionPlayground
            snippets={snippets}
            settings={settings}
            latestClipboard={latestClipboard}
            suggestedTrigger={suggestedTrigger}
            onClearSuggestion={() => setSuggestedTrigger(null)}
            onRequestForm={(snippet, onComplete) =>
              setPendingForm({ snippet, onComplete })
            }
            onExpansionRecorded={handleExpansionRecorded}
          />
        )}

        {activeSection === 'clipboard' && (
          <ClipboardHistory
            items={clipboardItems}
            onAdd={async (content) => {
              await addClipboardItem(content);
              await reloadAll();
            }}
            onTogglePin={async (id, pinned) => {
              await togglePinClipboard(id, pinned);
              await reloadAll();
            }}
            onDelete={async (id) => {
              await deleteClipboardItem(id);
              await reloadAll();
            }}
            onClearUnpinned={async () => {
              await clearUnpinnedClipboard();
              await reloadAll();
              notify('Cleared unpinned clipboard entries.');
            }}
            onConvertToSnippet={handleConvertClipToSnippet}
            onNotify={notify}
          />
        )}

        {activeSection === 'analytics' && (
          <StatsDashboard
            snippets={snippets}
            folders={folders}
            settings={settings}
            onResetStats={handleResetStats}
          />
        )}

        {activeSection === 'settings' && (
          <SettingsView
            settings={settings}
            isDark={isDark}
            onUpdateSettings={handleUpdateSettings}
            onToggleTheme={toggleTheme}
            onExportBackup={exportBackup}
            onImportBackup={handleImportBackup}
            onResetDefaults={handleResetDefaults}
            onNotify={notify}
          />
        )}
      </main>

      {/* Modals */}
      <QuickSearchModal
        open={quickSearchOpen}
        snippets={snippets}
        clipboardItems={clipboardItems}
        latestClipboard={latestClipboard}
        onClose={() => setQuickSearchOpen(false)}
        onSelectSnippet={handleQuickSearchSnippet}
        onCopyClip={handleCopyClip}
      />

      <FillInFormModal
        snippet={pendingForm?.snippet ?? null}
        latestClipboard={latestClipboard}
        onCancel={() => setPendingForm(null)}
        onSubmit={(resolved, cursorOffset) => {
          const callback = pendingForm?.onComplete;
          setPendingForm(null);
          callback?.(resolved, cursorOffset);
        }}
      />

      <LicenseModal
        open={licenseOpen}
        settings={settings}
        onClose={() => setLicenseOpen(false)}
        onUpdateSettings={handleUpdateSettings}
        onNotify={notify}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-4 right-4 z-50 rounded-md border px-3.5 py-2 text-xs font-medium shadow-lg transition-opacity ${
            toast.tone === 'error'
              ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-500/40 dark:bg-red-950 dark:text-red-200'
              : 'border-slate-200 bg-slate-900 text-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default App;
