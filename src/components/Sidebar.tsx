import React, { useState } from 'react';
import {
  BarChart3,
  ClipboardList,
  FileText,
  FolderPlus,
  KeyRound,
  Keyboard,
  Moon,
  Pause,
  Play,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
} from 'lucide-react';
import { AppSettings, Folder, NavSection } from '../types';
import { APP_NAME, FOLDER_COLORS, FREE_TRIAL_LIMIT } from '../lib/config';

interface SidebarProps {
  activeSection: NavSection;
  selectedFolderId: string | null;
  folders: Folder[];
  snippetCounts: Record<string, number>;
  totalSnippets: number;
  clipboardCount: number;
  settings: AppSettings;
  isDark: boolean;
  onSelectSection: (section: NavSection) => void;
  onSelectFolder: (folderId: string | null) => void;
  onCreateFolder: (name: string, color: string) => Promise<void>;
  onDeleteFolder: (folderId: string) => Promise<void>;
  onOpenQuickSearch: () => void;
  onTogglePause: () => void;
  onToggleTheme: () => void;
  onOpenLicense: () => void;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  selectedFolderId,
  folders,
  snippetCounts,
  totalSnippets,
  clipboardCount,
  settings,
  isDark,
  onSelectSection,
  onSelectFolder,
  onCreateFolder,
  onDeleteFolder,
  onOpenQuickSearch,
  onTogglePause,
  onToggleTheme,
  onOpenLicense,
  onCloseMobile,
}) => {
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [folderColor, setFolderColor] = useState(FOLDER_COLORS[0]);
  const [submitting, setSubmitting] = useState(false);

  const handleFolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = folderName.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      await onCreateFolder(trimmed, folderColor);
      setFolderName('');
      setCreatingFolder(false);
    } finally {
      setSubmitting(false);
    }
  };

  const navItems: Array<{
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    meta?: number;
  }> = [
    { id: 'snippets', label: 'All Snippets', icon: FileText, meta: totalSnippets },
    { id: 'playground', label: 'Live Playground', icon: Keyboard },
    { id: 'clipboard', label: 'Clipboard History', icon: ClipboardList, meta: clipboardCount },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const handleNavClick = (section: NavSection) => {
    onSelectSection(section);
    if (section === 'snippets') {
      onSelectFolder(null);
    }
    onCloseMobile?.();
  };

  const handleFolderClick = (id: string) => {
    onSelectSection('snippets');
    onSelectFolder(id);
    onCloseMobile?.();
  };

  const remainingTrial = Math.max(0, FREE_TRIAL_LIMIT - settings.trial_count);

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-slate-200 bg-slate-50/90 dark:border-slate-800 dark:bg-slate-900/95">
      {/* Brand Header */}
      <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
        <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          {APP_NAME}
        </span>
        <button
          type="button"
          onClick={onToggleTheme}
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>

      {/* Quick Search Button */}
      <div className="px-3 pt-3 pb-2">
        <button
          type="button"
          onClick={() => {
            onOpenQuickSearch();
            onCloseMobile?.();
          }}
          className="flex w-full items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-400 dark:hover:border-slate-600 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <span className="flex items-center gap-2 whitespace-nowrap">
            <Search className="h-3.5 w-3.5 shrink-0" />
            Quick Search
          </span>
          <kbd className="font-mono text-[10px] text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0">
            Ctrl+K
          </kbd>
        </button>
      </div>

      {/* Primary Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-2">
        <nav aria-label="Workspace sections" className="space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              activeSection === item.id &&
              (item.id !== 'snippets' || selectedFolderId === null);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  isActive
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                    : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate whitespace-nowrap">
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </span>
                {typeof item.meta === 'number' && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      isActive
                        ? 'text-blue-600 dark:text-blue-300'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {item.meta}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Folders Section */}
        <div className="mt-6 border-t border-slate-200 pt-4 dark:border-slate-800">
          <div className="mb-2 flex items-center justify-between px-2.5">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Folders
            </span>
            <button
              type="button"
              onClick={() => setCreatingFolder((prev) => !prev)}
              title="New folder"
              aria-label="New folder"
              className="flex h-6 w-6 items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              {creatingFolder ? (
                <Plus className="h-3.5 w-3.5 rotate-45 transition-transform" />
              ) : (
                <FolderPlus className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {creatingFolder && (
            <form
              onSubmit={handleFolderSubmit}
              className="mb-3 space-y-2 rounded-md border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-800"
            >
              <input
                type="text"
                autoFocus
                value={folderName}
                onChange={(e) => setFolderName(e.target.value)}
                placeholder="Folder name"
                className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
              />
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  {FOLDER_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setFolderColor(color)}
                      aria-label={`Select color ${color}`}
                      className={`h-4 w-4 rounded-sm transition-transform ${
                        folderColor === color
                          ? 'scale-110 ring-2 ring-slate-400 ring-offset-1 dark:ring-offset-slate-800'
                          : 'opacity-75 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  disabled={!folderName.trim() || submitting}
                  className="rounded bg-blue-600 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  Add
                </button>
              </div>
            </form>
          )}

          <div className="space-y-0.5">
            {folders.map((folder) => {
              const isSelected =
                activeSection === 'snippets' && selectedFolderId === folder.id;
              const count = snippetCounts[folder.id] ?? 0;
              return (
                <div
                  key={folder.id}
                  className={`group flex items-center justify-between rounded-md px-2.5 py-1.5 text-sm transition-colors ${
                    isSelected
                      ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                      : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleFolderClick(folder.id)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                      style={{ backgroundColor: folder.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{folder.name}</span>
                  </button>
                  <div className="flex items-center gap-1 pl-2">
                    <span className="font-mono text-xs tabular-nums text-slate-400 group-hover:hidden dark:text-slate-500">
                      {count}
                    </span>
                    {folders.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteFolder(folder.id)}
                        title={`Delete ${folder.name}`}
                        aria-label={`Delete folder ${folder.name}`}
                        className="hidden h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600 group-hover:flex dark:hover:bg-red-500/15 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Controls: Pause & License */}
      <div className="space-y-2 border-t border-slate-200 p-3 dark:border-slate-800">
        <button
          type="button"
          onClick={onTogglePause}
          className={`flex w-full items-center justify-between rounded-md border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
            settings.is_paused
              ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
          }`}
        >
          <span className="flex items-center gap-2 whitespace-nowrap">
            {settings.is_paused ? (
              <Play className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <Pause className="h-3.5 w-3.5 shrink-0" />
            )}
            {settings.is_paused ? 'Resume Expansion' : 'Expansion Active'}
          </span>
          <span className="text-[11px] opacity-75 whitespace-nowrap">
            {settings.is_paused ? 'Paused' : 'Pause'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenLicense();
            onCloseMobile?.();
          }}
          className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <span className="flex items-center gap-2 whitespace-nowrap">
            <KeyRound className="h-3.5 w-3.5 shrink-0" />
            {settings.is_licensed ? 'Pro License' : 'Trial Plan'}
          </span>
          <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {settings.is_licensed ? 'Active' : `${remainingTrial} left`}
          </span>
        </button>
      </div>
    </aside>
  );
};
