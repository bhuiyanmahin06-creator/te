import React, { useState } from 'react';
import { CheckCircle2, KeyRound, X } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { AppSettings } from '../types';
import { FREE_TRIAL_LIMIT, GUMROAD_PRODUCT_ID } from '../lib/config';

interface LicenseModalProps {
  open: boolean;
  settings: AppSettings;
  onClose: () => void;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

export const LicenseModal: React.FC<LicenseModalProps> = ({
  open,
  settings,
  onClose,
  onUpdateSettings,
  onNotify,
}) => {
  const [licenseKey, setLicenseKey] = useState(settings.license_key);
  const [error, setError] = useState<string | null>(null);
  const [activating, setActivating] = useState(false);

  if (!open) return null;

  const remaining = Math.max(0, FREE_TRIAL_LIMIT - settings.trial_count);
  const progressPct = Math.min(100, Math.round((settings.trial_count / FREE_TRIAL_LIMIT) * 100));

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = licenseKey.trim();
    if (cleaned.length < 8) {
      setError('Enter a valid Gumroad license key (at least 8 characters).');
      return;
    }
    setError(null);
    setActivating(true);
    try {
      const isValid = await invoke<boolean>('verify_gumroad_license', {
        productId: GUMROAD_PRODUCT_ID,
        licenseKey: cleaned,
      });
      if (!isValid) {
        setError('This license key is invalid, refunded, or chargebacked.');
        return;
      }

      await onUpdateSettings({
        ...settings,
        is_licensed: true,
        license_key: cleaned,
      });
      onNotify('Pro license activated. Your license status is saved locally for offline use.');
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setActivating(false);
    }
  };

  const handleDeactivate = async () => {
    await onUpdateSettings({
      ...settings,
      is_licensed: false,
      license_key: '',
    });
    setLicenseKey('');
    onNotify('License removed. Trial counter resumed.');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 px-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="License and trial status"
        className="w-full max-w-md overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              License &amp; Trial Status
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close license modal"
            className="flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-5">
          {settings.is_licensed ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Pro license active</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Unlimited snippet expansions enabled for product{' '}
                <span className="font-mono">{GUMROAD_PRODUCT_ID}</span>.
              </p>
              <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                {settings.license_key}
              </div>
              <button
                type="button"
                onClick={handleDeactivate}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Deactivate Key
              </button>
            </div>
          ) : (
            <form onSubmit={handleActivate} className="space-y-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Free trial usage
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {settings.trial_count} / {FREE_TRIAL_LIMIT} ({remaining} left)
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-2 rounded-full bg-blue-600 transition-all dark:bg-blue-500"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300">
                  {error}
                </div>
              )}

              <div>
                <label
                  htmlFor="gumroad-key"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Gumroad license key
                </label>
                <input
                  id="gumroad-key"
                  type="text"
                  value={licenseKey}
                  onChange={(e) => setLicenseKey(e.target.value)}
                  placeholder="XXXX-XXXX-XXXX-XXXX"
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Product ID: <span className="font-mono">{GUMROAD_PRODUCT_ID}</span>. Online Gumroad API verification runs in the Rust backend via <span className="font-mono">reqwest</span> on desktop builds.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={activating}
                  className="rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  {activating ? 'Verifying...' : 'Activate License'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
