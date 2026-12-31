import React, { useEffect, useRef, useState } from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';
import { AppSettings, BackupPayload } from '../types';
import { getStorageMode, isTauriRuntime } from '../lib/db';

interface SettingsViewProps {
  settings: AppSettings;
  isDark: boolean;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onToggleTheme: () => void;
  onExportBackup: () => Promise<BackupPayload>;
  onImportBackup: (payload: BackupPayload) => Promise<void>;
  onResetDefaults: () => Promise<void>;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  isDark,
  onUpdateSettings,
  onToggleTheme,
  onExportBackup,
  onImportBackup,
  onResetDefaults,
  onNotify,
}) => {
  const [hotkey, setHotkey] = useState(settings.hotkey);
  const [wpm, setWpm] = useState(String(settings.wpm));
  const [autostartEnabled, setAutostartEnabled] = useState(false);
  const [autostartBusy, setAutostartBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const storageMode = getStorageMode();
  const isTauri = isTauriRuntime();

  useEffect(() => {
    setHotkey(settings.hotkey);
    setWpm(String(settings.wpm));
  }, [settings.hotkey, settings.wpm]);

  useEffect(() => {
    if (!isTauri) return;
    let active = true;
    (async () => {
      try {
        const { isEnabled } = await import('@tauri-apps/plugin-autostart');
        const enabled = await isEnabled();
        if (active) setAutostartEnabled(enabled);
      } catch {
        // Ignore if unavailable
      }
    })();
    return () => {
      active = false;
    };
  }, [isTauri]);

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedWpm = Math.max(15, Math.min(200, Number(wpm) || 40));
    setWpm(String(parsedWpm));
    await onUpdateSettings({
      ...settings,
      hotkey: hotkey.trim() || 'Ctrl+Shift+Space',
      wpm: parsedWpm,
    });
    onNotify('Preferences saved.');
  };

  const handleToggleAutostart = async () => {
    if (!isTauri || autostartBusy) return;
    setAutostartBusy(true);
    try {
      const { enable, disable } = await import('@tauri-apps/plugin-autostart');
      if (autostartEnabled) {
        await disable();
        setAutostartEnabled(false);
        onNotify('Start with Windows disabled.');
      } else {
        await enable();
        setAutostartEnabled(true);
        onNotify('Start with Windows enabled.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update autostart.';
      onNotify(msg, 'error');
    } finally {
      setAutostartBusy(false);
    }
  };

  const handleExport = async () => {
    const payload = await onExportBackup();
    const serialized = JSON.stringify(payload, null, 2);
    const defaultName = `typeflow-backup-${new Date().toISOString().slice(0, 10)}.json`;

    if (isTauri) {
      try {
        const { save } = await import('@tauri-apps/plugin-dialog');
        const { writeTextFile } = await import('@tauri-apps/plugin-fs');
        const targetPath = await save({
          defaultPath: defaultName,
          filters: [{ name: 'JSON Backup', extensions: ['json'] }],
        });
        if (!targetPath) return;
        await writeTextFile(targetPath, serialized);
        onNotify('Backup exported successfully.');
        return;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to write backup file.';
        onNotify(message, 'error');
        return;
      }
    }

    // Browser preview fallback
    const blob = new Blob([serialized], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = defaultName;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('JSON backup downloaded.');
  };

  const handleImportClick = async () => {
    if (isTauri) {
      try {
        const { open } = await import('@tauri-apps/plugin-dialog');
        const { readTextFile } = await import('@tauri-apps/plugin-fs');
        const selected = await open({
          multiple: false,
          filters: [{ name: 'JSON Backup', extensions: ['json'] }],
        });
        if (!selected || typeof selected !== 'string') return;
        const text = await readTextFile(selected);
        const parsed = JSON.parse(text) as BackupPayload;
        await onImportBackup(parsed);
        onNotify('Backup imported successfully.');
        return;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to read backup file.';
        onNotify(message, 'error');
        return;
      }
    }

    fileInputRef.current?.click();
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupPayload;
      await onImportBackup(parsed);
      onNotify('Backup restored successfully.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to parse JSON backup.';
      onNotify(message, 'error');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-white px-6 py-6 dark:bg-slate-950">
      <div className="mx-auto w-full max-w-2xl space-y-6">
        <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
          <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Settings
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Configure shortcuts, startup behavior, appearance, and JSON backup/restore for local or cloud-synced folders.
          </p>
        </div>

        {/* General Preferences */}
        <form
          onSubmit={handleSavePrefs}
          className="space-y-4 border-b border-slate-200 pb-6 dark:border-slate-800"
        >
          <h2 className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            General Preferences
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="setting-hotkey"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Global quick-search hotkey
              </label>
              <input
                id="setting-hotkey"
                type="text"
                value={hotkey}
                onChange={(e) => setHotkey(e.target.value)}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="setting-wpm"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Baseline typing speed (WPM)
              </label>
              <input
                id="setting-wpm"
                type="number"
                min={15}
                max={200}
                value={wpm}
                onChange={(e) => setWpm(e.target.value)}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Active backend: {storageMode === 'sqlite' ? 'Tauri SQLite' : 'Browser localStorage (SQLite schema mirror)'}
            </span>
            <button
              type="submit"
              className="rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap"
            >
              Save Preferences
            </button>
          </div>
        </form>

        {/* Appearance & Behavior */}
        <div className="space-y-4 border-b border-slate-200 pb-6 dark:border-slate-800">
          <h2 className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            Appearance &amp; Behavior
          </h2>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Color Theme</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Switch between light and dark workspace surfaces.
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {isDark ? 'Use Light Mode' : 'Use Dark Mode'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Text Expansion Engine
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Temporarily pause trigger detection without deleting snippets.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ ...settings, is_paused: !settings.is_paused })
              }
              className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {settings.is_paused ? 'Resume' : 'Pause'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Start with Windows
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Launch TypeFlow automatically in the system tray when signing in.
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleAutostart}
              disabled={!isTauri || autostartBusy}
              className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {isTauri ? (autostartEnabled ? 'Enabled' : 'Disabled') : 'Desktop Only'}
            </button>
          </div>
        </div>

        {/* Backup & Restore */}
        <div className="space-y-4">
          <h2 className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            Backup &amp; Restore
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Save or import a JSON backup from any local folder (including Google Drive or OneDrive synced directories) using native Tauri dialogs on desktop.
          </p>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export Backup (.json)
            </button>

            <button
              type="button"
              onClick={handleImportClick}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              Import Backup (.json)
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileSelected}
              className="hidden"
            />

            <button
              type="button"
              onClick={onResetDefaults}
              className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-white px-3.5 py-2 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 dark:border-red-500/40 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-500/10 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Sample Data
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
