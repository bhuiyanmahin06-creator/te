import { Snippet } from '../types';
import { isTauriRuntime } from './db';
import { countCharsAfterCursor } from './variables';

export type WindowLabel = 'main' | 'quick-search' | 'fill-in-form';

export interface ClipboardChangedEvent {
  content: string;
  timestamp: number;
}

export interface FillInFormPayload {
  snippet: Snippet;
  latestClipboard: string;
}

/**
 * Returns the active Tauri window label (`main`, `quick-search`, or `fill-in-form`).
 * Defaults to `main` in the browser web preview.
 */
export async function getCurrentWindowLabel(): Promise<WindowLabel> {
  if (!isTauriRuntime()) return 'main';
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const label = getCurrentWindow().label;
    if (label === 'quick-search' || label === 'fill-in-form') {
      return label;
    }
    return 'main';
  } catch {
    return 'main';
  }
}

/**
 * Hides the current Tauri window (safe no-op in browser preview).
 */
export async function hideCurrentWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().hide();
  } catch {
    // Ignore in browser or if window already closed
  }
}

/**
 * Shows, centers, and focuses one of the secondary frameless windows (`quick-search` or `fill-in-form`).
 * Optionally emits a typed payload event to the target window first.
 */
export async function showSecondaryWindow(
  label: 'quick-search' | 'fill-in-form',
  event?: { name: string; payload: unknown }
): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const { emitTo } = await import('@tauri-apps/api/event');
    const target = await WebviewWindow.getByLabel(label);
    if (!target) return false;

    if (event) {
      await emitTo(label, event.name, event.payload);
    }
    await target.center();
    await target.show();
    await target.setFocus();
    return true;
  } catch {
    return false;
  }
}

/**
 * Emits a cross-window Tauri event (no-op in browser).
 */
export async function emitEngineEvent(name: string, payload?: unknown): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { emit } = await import('@tauri-apps/api/event');
    await emit(name, payload);
  } catch {
    // Ignore in browser
  }
}

/**
 * Subscribes to a named Tauri event and returns an unsubscribe cleanup function.
 */
export async function listenEngineEvent<T>(
  name: string,
  handler: (payload: T) => void
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  const { listen } = await import('@tauri-apps/api/event');
  return listen<T>(name, (event) => {
    handler(event.payload);
  });
}

/**
 * Registers a customizable global OS shortcut (e.g., `Ctrl+Shift+Space`) via tauri-plugin-global-shortcut.
 * Translates common user-facing modifier names (`Ctrl` -> `CommandOrControl`).
 */
export async function registerGlobalQuickSearchShortcut(
  hotkey: string,
  onTrigger: () => void
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};

  const normalized = hotkey
    .split('+')
    .map((part) => {
      const lower = part.trim().toLowerCase();
      if (lower === 'ctrl' || lower === 'control') return 'CommandOrControl';
      if (lower === 'cmd' || lower === 'command') return 'Super';
      if (lower === 'space') return 'Space';
      return part.trim();
    })
    .filter(Boolean)
    .join('+');

  if (!normalized) return () => {};

  try {
    const { register, unregister, isRegistered } = await import(
      '@tauri-apps/plugin-global-shortcut'
    );
    const already = await isRegistered(normalized);
    if (already) {
      await unregister(normalized);
    }
    await register(normalized, (event) => {
      if (event.state === 'Pressed') {
        onTrigger();
      }
    });
    return () => {
      void unregister(normalized).catch(() => {});
    };
  } catch {
    return () => {};
  }
}

/**
 * Syncs active snippets and paused flag to the Rust keyboard hook engine.
 */
export async function syncSnippetsToEngine(
  snippets: Snippet[],
  isPaused: boolean
): Promise<void> {
  if (!isTauriRuntime()) return;
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('sync_snippets_to_engine', {
    snippets,
    isPaused,
  });
}

/**
 * Captures the currently focused OS window handle for later focus restoration.
 */
export async function captureActiveWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('capture_active_window');
}

/**
 * Injects resolved Unicode text into the target window via CF_UNICODETEXT + Ctrl+V.
 */
export async function injectTextToTarget(
  text: string,
  cursorOffset: number,
  restoreFocus: boolean
): Promise<void> {
  if (!isTauriRuntime()) return;
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('inject_text_to_target', {
    text,
    cursorOffset,
    restoreFocus,
  });
}

/**
 * Subscribes to native Rust engine events (`trigger-matched` and `clipboard-changed`).
 */
export async function subscribeToEngineEvents(handlers: {
  onTriggerMatched: (snippet: Snippet) => void;
  onClipboardChanged: (payload: ClipboardChangedEvent) => void;
}): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  const { listen } = await import('@tauri-apps/api/event');
  const unlistenTrigger = await listen<Snippet>('trigger-matched', (event) => {
    handlers.onTriggerMatched(event.payload);
  });
  const unlistenClipboard = await listen<ClipboardChangedEvent>(
    'clipboard-changed',
    (event) => {
      handlers.onClipboardChanged(event.payload);
    }
  );
  return () => {
    unlistenTrigger();
    unlistenClipboard();
  };
}

/**
 * Calculates how many Left Arrow keystrokes are needed after paste to land at `{cursor}`.
 */
export function computeCursorOffset(text: string, cursorIndex: number | null): number {
  return countCharsAfterCursor(text, cursorIndex);
}
