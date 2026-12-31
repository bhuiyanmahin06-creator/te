import React, { useMemo } from 'react';
import { RotateCcw } from 'lucide-react';
import { AppSettings, Folder, Snippet } from '../types';
import { CHARS_PER_MIN } from '../lib/config';

interface StatsDashboardProps {
  snippets: Snippet[];
  folders: Folder[];
  settings: AppSettings;
  onResetStats: () => Promise<void>;
}

export const StatsDashboard: React.FC<StatsDashboardProps> = ({
  snippets,
  folders,
  settings,
  onResetStats,
}) => {
  const stats = useMemo(() => {
    const totalExpansions = snippets.reduce((sum, s) => sum + s.usage_count, 0);
    const minutesSaved = settings.total_chars_saved / CHARS_PER_MIN;
    const topSnippets = [...snippets]
      .sort((a, b) => b.usage_count - a.usage_count)
      .slice(0, 10);
    const maxUsage = Math.max(1, ...topSnippets.map((s) => s.usage_count));

    const folderBreakdown = folders.map((folder) => {
      const folderSnippets = snippets.filter((s) => s.folder_id === folder.id);
      const count = folderSnippets.length;
      const uses = folderSnippets.reduce((sum, s) => sum + s.usage_count, 0);
      return { folder, count, uses };
    });

    const maxFolderUses = Math.max(1, ...folderBreakdown.map((f) => f.uses));

    return {
      totalExpansions,
      minutesSaved,
      topSnippets,
      maxUsage,
      folderBreakdown,
      maxFolderUses,
    };
  }, [snippets, folders, settings.total_chars_saved]);

  const formatTimeSaved = (mins: number) => {
    if (mins < 1) return `${Math.round(mins * 60)} sec`;
    if (mins < 60) return `${mins.toFixed(1)} min`;
    const hrs = Math.floor(mins / 60);
    const rem = Math.round(mins % 60);
    return `${hrs}h ${rem}m`;
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-white px-6 py-6 dark:bg-slate-950">
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Analytics Dashboard
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Measured keystrokes saved and snippet leaderboard across your workspace (estimated at{' '}
              <span className="tabular-nums font-medium">{CHARS_PER_MIN} chars/min</span>).
            </p>
          </div>
          <button
            type="button"
            onClick={onResetStats}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Counters
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-md border border-slate-200 bg-slate-50/60 sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/50">
          <div className="p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Total Snippets Expanded</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {stats.totalExpansions.toLocaleString()}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Total Characters Saved</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {settings.total_chars_saved.toLocaleString()}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Estimated Time Saved</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {formatTimeSaved(stats.minutesSaved)}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Active Snippets</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {snippets.length}
            </p>
          </div>
        </div>

        {/* Two-column Breakdown */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          {/* Top Used Snippets Leaderboard */}
          <div className="lg:col-span-3">
            <h2 className="mb-3 text-xs font-semibold text-slate-600 dark:text-slate-400">
              Top Used Snippets Leaderboard
            </h2>
            <div className="overflow-hidden rounded-md border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                  <tr>
                    <th className="w-10 px-3 py-2.5 text-center font-medium">#</th>
                    <th className="px-3 py-2.5 font-medium">Trigger</th>
                    <th className="px-3 py-2.5 font-medium">Title</th>
                    <th className="px-4 py-2.5 text-right font-medium">Uses</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {stats.topSnippets.map((snippet, idx) => {
                    const pct = Math.round((snippet.usage_count / stats.maxUsage) * 100);
                    return (
                      <tr
                        key={snippet.id}
                        className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-900/50"
                      >
                        <td className="px-3 py-2.5 text-center font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-xs text-blue-700 dark:text-blue-300 whitespace-nowrap">
                          {snippet.trigger}
                        </td>
                        <td className="px-3 py-2.5 text-slate-800 dark:text-slate-200">
                          <div className="truncate">{snippet.title}</div>
                          <div className="mt-1 h-1 w-full rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-1 rounded-full bg-blue-600 dark:bg-blue-500"
                              style={{ width: `${Math.max(4, pct)}%` }}
                            />
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                          {snippet.usage_count}
                        </td>
                      </tr>
                    );
                  })}
                  {stats.topSnippets.length === 0 && (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400"
                      >
                        No snippet usage recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Folder Breakdown */}
          <div className="lg:col-span-2">
            <h2 className="mb-3 text-xs font-semibold text-slate-600 dark:text-slate-400">
              Usage by Folder
            </h2>
            <div className="space-y-4 rounded-md border border-slate-200 p-4 dark:border-slate-800">
              {stats.folderBreakdown.map(({ folder, count, uses }) => {
                const widthPct = Math.round((uses / stats.maxFolderUses) * 100);
                return (
                  <div key={folder.id}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200">
                        <span
                          className="h-2.5 w-2.5 rounded-[3px] shrink-0"
                          style={{ backgroundColor: folder.color }}
                        />
                        {folder.name}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {uses} uses · {count} items
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-1.5 rounded-full transition-all"
                        style={{
                          width: `${uses > 0 ? Math.max(6, widthPct) : 0}%`,
                          backgroundColor: folder.color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
