import type Database from '@tauri-apps/plugin-sql';
import {
  AppSettings,
  BackupPayload,
  ClipboardItem,
  Folder,
  Snippet,
} from '../types';
import { APP_VERSION, DB_PATH, DEFAULT_HOTKEY, DEFAULT_WPM } from './config';

const STORAGE_KEYS = {
  folders: 'typeflow_folders_v1',
  snippets: 'typeflow_snippets_v1',
  clipboard: 'typeflow_clipboard_v1',
  settings: 'typeflow_settings_v1',
};

let tauriDb: Database | null = null;
let initialized = false;
let usingSqlite = false;

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  );
}

export function getStorageMode(): 'sqlite' | 'browser' {
  return usingSqlite ? 'sqlite' : 'browser';
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export const DEFAULT_SETTINGS: AppSettings = {
  trial_count: 12,
  is_licensed: false,
  license_key: '',
  hotkey: DEFAULT_HOTKEY,
  total_chars_saved: 1842,
  is_paused: false,
  wpm: DEFAULT_WPM,
};

function createSeedFolders(now: number): Folder[] {
  return [
    { id: 'fld_work', name: 'Work & Email', color: '#2563EB', created_at: now - 86400000 * 7 },
    { id: 'fld_bangla', name: 'Bangla Unicode', color: '#0D9488', created_at: now - 86400000 * 6 },
    { id: 'fld_dates', name: 'Dates & Forms', color: '#7C3AED', created_at: now - 86400000 * 5 },
    { id: 'fld_dev', name: 'Engineering', color: '#D97706', created_at: now - 86400000 * 4 },
  ];
}

function createSeedSnippets(now: number): Snippet[] {
  return [
    {
      id: 'snp_sig',
      folder_id: 'fld_work',
      title: 'Professional Email Sign-off',
      trigger: ';sig',
      content: 'Best regards,\nMahin Bhuiyan\nProduct Engineering\n{date}',
      usage_count: 18,
      created_at: now - 86400000 * 7,
    },
    {
      id: 'snp_meet',
      folder_id: 'fld_dates',
      title: 'Meeting Follow-up Form',
      trigger: ';meet',
      content:
        'Hi {form:Recipient Name},\n\nThanks for speaking about {form:Topic} on {date}. Our next check-in is scheduled for {date+7d}.\n\nLet me know if anything changes:\n{cursor}',
      usage_count: 9,
      created_at: now - 86400000 * 6,
    },
    {
      id: 'snp_bn_greet',
      folder_id: 'fld_bangla',
      title: 'Bangla Polite Greeting',
      trigger: ';bn',
      content: 'আসসালামু আলাইকুম {form:নাম:স্যার}, আশা করি আপনি ভালো আছেন। আজ {date} তারিখে আপনার সাথে যোগাযোগ করছি। {cursor}',
      usage_count: 14,
      created_at: now - 86400000 * 5,
    },
    {
      id: 'snp_bn_thanks',
      folder_id: 'fld_bangla',
      title: 'Bangla Order Confirmation',
      trigger: ';thanks',
      content:
        'ধন্যবাদ! আপনার অর্ডারটি সফলভাবে নিশ্চিত করা হয়েছে। সম্ভাব্য ডেলিভারির তারিখ: {date+3d}। যেকোনো প্রয়োজনে এই মেসেজে রিপ্লাই দিন।',
      usage_count: 7,
      created_at: now - 86400000 * 4,
    },
    {
      id: 'snp_addr',
      folder_id: 'fld_work',
      title: 'Office Mailing Address',
      trigger: ';addr',
      content: 'House 42, Road 11, Banani\nDhaka 1213, Bangladesh',
      usage_count: 11,
      created_at: now - 86400000 * 3,
    },
    {
      id: 'snp_pr',
      folder_id: 'fld_dev',
      title: 'Pull Request Summary',
      trigger: ';pr',
      content:
        '## Summary\n{cursor}\n\n## Verification\n- Tested locally on {date} at {time}\n- Verified link: {clipboard}',
      usage_count: 6,
      created_at: now - 86400000 * 2,
    },
    {
      id: 'snp_today',
      folder_id: 'fld_dates',
      title: 'ISO Timestamp',
      trigger: ';now',
      content: '{date} {time}',
      usage_count: 23,
      created_at: now - 86400000,
    },
  ];
}

function createSeedClipboard(now: number): ClipboardItem[] {
  return [
    {
      id: 'clip_1',
      content: 'https://github.com/bhuiyanmahin06-creator/te',
      pinned: 1,
      created_at: now - 3600000 * 4,
    },
    {
      id: 'clip_2',
      content: 'আগামীকাল সকাল ১১টায় টিম মিটিং অনুষ্ঠিত হবে।',
      pinned: 1,
      created_at: now - 3600000 * 2,
    },
    {
      id: 'clip_3',
      content: 'invoice-2026-12-31.pdf',
      pinned: 0,
      created_at: now - 60000 * 28,
    },
  ];
}

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors in restricted browsing contexts
  }
}

/**
 * Initializes SQLite via @tauri-apps/plugin-sql inside Tauri v2,
 * or falls back seamlessly to localStorage in web preview mode.
 */
export async function initDatabase(): Promise<void> {
  if (initialized) return;

  if (isTauriRuntime()) {
    try {
      const { default: SqlDatabase } = await import('@tauri-apps/plugin-sql');
      tauriDb = await SqlDatabase.load(DB_PATH);
      await tauriDb.execute(`
        CREATE TABLE IF NOT EXISTS folders (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          color TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
      `);
      await tauriDb.execute(`
        CREATE TABLE IF NOT EXISTS snippets (
          id TEXT PRIMARY KEY,
          folder_id TEXT NOT NULL,
          title TEXT NOT NULL,
          trigger TEXT NOT NULL UNIQUE,
          content TEXT NOT NULL,
          usage_count INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL
        );
      `);
      await tauriDb.execute(`
        CREATE TABLE IF NOT EXISTS clipboard_history (
          id TEXT PRIMARY KEY,
          content TEXT NOT NULL,
          pinned INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL
        );
      `);
      await tauriDb.execute(`
        CREATE TABLE IF NOT EXISTS app_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
      `);

      usingSqlite = true;
      const existingFolders = await tauriDb.select<Array<{ count: number }>>(
        'SELECT COUNT(*) as count FROM folders'
      );
      if ((existingFolders[0]?.count ?? 0) === 0) {
        await seedDatabaseSqlite();
      }
      initialized = true;
      return;
    } catch {
      tauriDb = null;
      usingSqlite = false;
    }
  }

  // Browser fallback using identical schema
  const existingFolders = readLocal<Folder[] | null>(STORAGE_KEYS.folders, null);
  if (!existingFolders) {
    const now = Date.now();
    writeLocal(STORAGE_KEYS.folders, createSeedFolders(now));
    writeLocal(STORAGE_KEYS.snippets, createSeedSnippets(now));
    writeLocal(STORAGE_KEYS.clipboard, createSeedClipboard(now));
    writeLocal(STORAGE_KEYS.settings, DEFAULT_SETTINGS);
  }
  initialized = true;
}

async function seedDatabaseSqlite(): Promise<void> {
  if (!tauriDb) return;
  const now = Date.now();
  for (const folder of createSeedFolders(now)) {
    await tauriDb.execute(
      'INSERT OR IGNORE INTO folders (id, name, color, created_at) VALUES ($1, $2, $3, $4)',
      [folder.id, folder.name, folder.color, folder.created_at]
    );
  }
  for (const snippet of createSeedSnippets(now)) {
    await tauriDb.execute(
      'INSERT OR IGNORE INTO snippets (id, folder_id, title, trigger, content, usage_count, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [
        snippet.id,
        snippet.folder_id,
        snippet.title,
        snippet.trigger,
        snippet.content,
        snippet.usage_count,
        snippet.created_at,
      ]
    );
  }
  for (const clip of createSeedClipboard(now)) {
    await tauriDb.execute(
      'INSERT OR IGNORE INTO clipboard_history (id, content, pinned, created_at) VALUES ($1, $2, $3, $4)',
      [clip.id, clip.content, clip.pinned, clip.created_at]
    );
  }
  await saveSettings(DEFAULT_SETTINGS);
}

// --- Folders ---
export async function listFolders(): Promise<Folder[]> {
  await initDatabase();
  if (usingSqlite && tauriDb) {
    return tauriDb.select<Folder[]>('SELECT * FROM folders ORDER BY created_at ASC');
  }
  return readLocal<Folder[]>(STORAGE_KEYS.folders, []);
}

export async function createFolder(name: string, color: string): Promise<Folder> {
  await initDatabase();
  const folder: Folder = {
    id: generateId('fld'),
    name: name.trim(),
    color,
    created_at: Date.now(),
  };
  if (usingSqlite && tauriDb) {
    await tauriDb.execute(
      'INSERT INTO folders (id, name, color, created_at) VALUES ($1, $2, $3, $4)',
      [folder.id, folder.name, folder.color, folder.created_at]
    );
  } else {
    const folders = readLocal<Folder[]>(STORAGE_KEYS.folders, []);
    writeLocal(STORAGE_KEYS.folders, [...folders, folder]);
  }
  return folder;
}

export async function deleteFolder(id: string): Promise<void> {
  await initDatabase();
  if (usingSqlite && tauriDb) {
    await tauriDb.execute('DELETE FROM snippets WHERE folder_id = $1', [id]);
    await tauriDb.execute('DELETE FROM folders WHERE id = $1', [id]);
  } else {
    const folders = readLocal<Folder[]>(STORAGE_KEYS.folders, []).filter((f) => f.id !== id);
    const snippets = readLocal<Snippet[]>(STORAGE_KEYS.snippets, []).filter(
      (s) => s.folder_id !== id
    );
    writeLocal(STORAGE_KEYS.folders, folders);
    writeLocal(STORAGE_KEYS.snippets, snippets);
  }
}

// --- Snippets ---
export async function listSnippets(): Promise<Snippet[]> {
  await initDatabase();
  if (usingSqlite && tauriDb) {
    return tauriDb.select<Snippet[]>('SELECT * FROM snippets ORDER BY created_at DESC');
  }
  return readLocal<Snippet[]>(STORAGE_KEYS.snippets, []);
}

export async function upsertSnippet(input: Omit<Snippet, 'id' | 'created_at' | 'usage_count'> & {
  id?: string;
  usage_count?: number;
  created_at?: number;
}): Promise<Snippet> {
  await initDatabase();
  const normalizedTrigger = input.trigger.trim();
  const snippet: Snippet = {
    id: input.id ?? generateId('snp'),
    folder_id: input.folder_id,
    title: input.title.trim() || 'Untitled Snippet',
    trigger: normalizedTrigger,
    content: input.content,
    usage_count: input.usage_count ?? 0,
    created_at: input.created_at ?? Date.now(),
  };

  if (usingSqlite && tauriDb) {
    const conflict = await tauriDb.select<Snippet[]>(
      'SELECT id FROM snippets WHERE lower(trigger) = lower($1) AND id != $2',
      [snippet.trigger, snippet.id]
    );
    if (conflict.length > 0) {
      throw new Error(`Trigger "${snippet.trigger}" is already used by another snippet.`);
    }
    await tauriDb.execute(
      `INSERT INTO snippets (id, folder_id, title, trigger, content, usage_count, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT(id) DO UPDATE SET
         folder_id = excluded.folder_id,
         title = excluded.title,
         trigger = excluded.trigger,
         content = excluded.content,
         usage_count = excluded.usage_count`,
      [
        snippet.id,
        snippet.folder_id,
        snippet.title,
        snippet.trigger,
        snippet.content,
        snippet.usage_count,
        snippet.created_at,
      ]
    );
  } else {
    const list = readLocal<Snippet[]>(STORAGE_KEYS.snippets, []);
    const duplicate = list.find(
      (s) => s.id !== snippet.id && s.trigger.toLowerCase() === snippet.trigger.toLowerCase()
    );
    if (duplicate) {
      throw new Error(`Trigger "${snippet.trigger}" is already used by "${duplicate.title}".`);
    }
    const idx = list.findIndex((s) => s.id === snippet.id);
    if (idx >= 0) {
      list[idx] = snippet;
    } else {
      list.unshift(snippet);
    }
    writeLocal(STORAGE_KEYS.snippets, list);
  }
  return snippet;
}

export async function deleteSnippet(id: string): Promise<void> {
  await initDatabase();
  if (usingSqlite && tauriDb) {
    await tauriDb.execute('DELETE FROM snippets WHERE id = $1', [id]);
  } else {
    const list = readLocal<Snippet[]>(STORAGE_KEYS.snippets, []).filter((s) => s.id !== id);
    writeLocal(STORAGE_KEYS.snippets, list);
  }
}

export async function recordSnippetExpansion(id: string, charsSaved: number): Promise<void> {
  await initDatabase();
  const safeSaved = Math.max(0, charsSaved);
  if (usingSqlite && tauriDb) {
    await tauriDb.execute('UPDATE snippets SET usage_count = usage_count + 1 WHERE id = $1', [id]);
  } else {
    const list = readLocal<Snippet[]>(STORAGE_KEYS.snippets, []);
    const target = list.find((s) => s.id === id);
    if (target) {
      target.usage_count += 1;
      writeLocal(STORAGE_KEYS.snippets, list);
    }
  }
  const settings = await loadSettings();
  await saveSettings({
    ...settings,
    total_chars_saved: settings.total_chars_saved + safeSaved,
    trial_count: settings.is_licensed ? settings.trial_count : settings.trial_count + 1,
  });
}

// --- Clipboard History ---
export async function listClipboardHistory(): Promise<ClipboardItem[]> {
  await initDatabase();
  if (usingSqlite && tauriDb) {
    return tauriDb.select<ClipboardItem[]>(
      'SELECT * FROM clipboard_history ORDER BY pinned DESC, created_at DESC'
    );
  }
  return readLocal<ClipboardItem[]>(STORAGE_KEYS.clipboard, []).sort(
    (a, b) => b.pinned - a.pinned || b.created_at - a.created_at
  );
}

export async function addClipboardItem(content: string): Promise<ClipboardItem> {
  await initDatabase();
  const now = Date.now();
  const item: ClipboardItem = {
    id: generateId('clip'),
    content,
    pinned: 0,
    created_at: now,
  };
  if (usingSqlite && tauriDb) {
    const existing = await tauriDb.select<ClipboardItem[]>(
      'SELECT * FROM clipboard_history WHERE content = $1 LIMIT 1',
      [content]
    );
    if (existing.length > 0) {
      const updated: ClipboardItem = { ...existing[0], created_at: now };
      await tauriDb.execute(
        'UPDATE clipboard_history SET created_at = $1 WHERE id = $2',
        [now, updated.id]
      );
      return updated;
    }

    await tauriDb.execute(
      'INSERT INTO clipboard_history (id, content, pinned, created_at) VALUES ($1, $2, $3, $4)',
      [item.id, item.content, item.pinned, item.created_at]
    );
    // Enforce cap: keep all pinned items + last 100 unpinned items.
    await tauriDb.execute(
      `DELETE FROM clipboard_history
       WHERE pinned = 0
         AND id NOT IN (
           SELECT id FROM clipboard_history
           WHERE pinned = 0
           ORDER BY created_at DESC
           LIMIT 100
         )`
    );
    return item;
  }

  const list = readLocal<ClipboardItem[]>(STORAGE_KEYS.clipboard, []);
  const existingIdx = list.findIndex((c) => c.content === content);
  if (existingIdx >= 0) {
    const updated: ClipboardItem = { ...list[existingIdx], created_at: now };
    list[existingIdx] = updated;
    writeLocal(STORAGE_KEYS.clipboard, list);
    return updated;
  }

  const pinned = list.filter((c) => c.pinned === 1);
  const unpinned = [item, ...list.filter((c) => c.pinned === 0)]
    .sort((a, b) => b.created_at - a.created_at)
    .slice(0, 100);
  writeLocal(STORAGE_KEYS.clipboard, [...pinned, ...unpinned]);
  return item;
}

export async function togglePinClipboard(id: string, pinned: boolean): Promise<void> {
  await initDatabase();
  const value = pinned ? 1 : 0;
  if (usingSqlite && tauriDb) {
    await tauriDb.execute('UPDATE clipboard_history SET pinned = $1 WHERE id = $2', [value, id]);
  } else {
    const list = readLocal<ClipboardItem[]>(STORAGE_KEYS.clipboard, []);
    const target = list.find((c) => c.id === id);
    if (target) {
      target.pinned = value;
      writeLocal(STORAGE_KEYS.clipboard, list);
    }
  }
}

export async function deleteClipboardItem(id: string): Promise<void> {
  await initDatabase();
  if (usingSqlite && tauriDb) {
    await tauriDb.execute('DELETE FROM clipboard_history WHERE id = $1', [id]);
  } else {
    const list = readLocal<ClipboardItem[]>(STORAGE_KEYS.clipboard, []).filter((c) => c.id !== id);
    writeLocal(STORAGE_KEYS.clipboard, list);
  }
}

export async function clearUnpinnedClipboard(): Promise<void> {
  await initDatabase();
  if (usingSqlite && tauriDb) {
    await tauriDb.execute('DELETE FROM clipboard_history WHERE pinned = 0');
  } else {
    const list = readLocal<ClipboardItem[]>(STORAGE_KEYS.clipboard, []).filter((c) => c.pinned === 1);
    writeLocal(STORAGE_KEYS.clipboard, list);
  }
}

// --- Settings ---
export async function loadSettings(): Promise<AppSettings> {
  await initDatabase();
  if (usingSqlite && tauriDb) {
    const rows = await tauriDb.select<Array<{ key: string; value: string }>>(
      'SELECT key, value FROM app_settings'
    );
    const map = new Map(rows.map((r) => [r.key, r.value]));
    return {
      trial_count: Number(map.get('trial_count') ?? DEFAULT_SETTINGS.trial_count),
      is_licensed: map.get('is_licensed') === 'true',
      license_key: map.get('license_key') ?? '',
      hotkey: map.get('hotkey') ?? DEFAULT_SETTINGS.hotkey,
      total_chars_saved: Number(map.get('total_chars_saved') ?? DEFAULT_SETTINGS.total_chars_saved),
      is_paused: map.get('is_paused') === 'true',
      wpm: Number(map.get('wpm') ?? DEFAULT_SETTINGS.wpm),
    };
  }
  return {
    ...DEFAULT_SETTINGS,
    ...readLocal<Partial<AppSettings>>(STORAGE_KEYS.settings, {}),
  };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await initDatabase();
  if (usingSqlite && tauriDb) {
    const pairs: Array<[string, string]> = [
      ['trial_count', String(settings.trial_count)],
      ['is_licensed', String(settings.is_licensed)],
      ['license_key', settings.license_key],
      ['hotkey', settings.hotkey],
      ['total_chars_saved', String(settings.total_chars_saved)],
      ['is_paused', String(settings.is_paused)],
      ['wpm', String(settings.wpm)],
    ];
    for (const [k, v] of pairs) {
      await tauriDb.execute(
        `INSERT INTO app_settings (key, value) VALUES ($1, $2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [k, v]
      );
    }
  } else {
    writeLocal(STORAGE_KEYS.settings, settings);
  }
}

// --- Backup & Restore ---
export async function exportBackup(): Promise<BackupPayload> {
  const [folders, snippets, clipboard_history, app_settings] = await Promise.all([
    listFolders(),
    listSnippets(),
    listClipboardHistory(),
    loadSettings(),
  ]);
  return {
    version: APP_VERSION,
    exported_at: Date.now(),
    folders,
    snippets,
    clipboard_history,
    app_settings,
  };
}

export async function importBackup(payload: BackupPayload): Promise<void> {
  await initDatabase();
  if (!Array.isArray(payload.folders) || !Array.isArray(payload.snippets)) {
    throw new Error('Invalid backup format: missing folders or snippets arrays.');
  }

  if (usingSqlite && tauriDb) {
    await tauriDb.execute('DELETE FROM snippets');
    await tauriDb.execute('DELETE FROM folders');
    await tauriDb.execute('DELETE FROM clipboard_history');
    for (const folder of payload.folders) {
      await tauriDb.execute(
        'INSERT INTO folders (id, name, color, created_at) VALUES ($1, $2, $3, $4)',
        [folder.id, folder.name, folder.color, folder.created_at]
      );
    }
    for (const snippet of payload.snippets) {
      await tauriDb.execute(
        'INSERT INTO snippets (id, folder_id, title, trigger, content, usage_count, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [
          snippet.id,
          snippet.folder_id,
          snippet.title,
          snippet.trigger,
          snippet.content,
          snippet.usage_count ?? 0,
          snippet.created_at ?? Date.now(),
        ]
      );
    }
    for (const clip of payload.clipboard_history ?? []) {
      await tauriDb.execute(
        'INSERT INTO clipboard_history (id, content, pinned, created_at) VALUES ($1, $2, $3, $4)',
        [clip.id, clip.content, clip.pinned ? 1 : 0, clip.created_at ?? Date.now()]
      );
    }
    if (payload.app_settings) {
      await saveSettings({ ...DEFAULT_SETTINGS, ...payload.app_settings });
    }
  } else {
    writeLocal(STORAGE_KEYS.folders, payload.folders);
    writeLocal(STORAGE_KEYS.snippets, payload.snippets);
    writeLocal(STORAGE_KEYS.clipboard, payload.clipboard_history ?? []);
    if (payload.app_settings) {
      writeLocal(STORAGE_KEYS.settings, { ...DEFAULT_SETTINGS, ...payload.app_settings });
    }
  }
}

export async function resetToDefaults(): Promise<void> {
  await initDatabase();
  const now = Date.now();
  await importBackup({
    version: APP_VERSION,
    exported_at: now,
    folders: createSeedFolders(now),
    snippets: createSeedSnippets(now),
    clipboard_history: createSeedClipboard(now),
    app_settings: DEFAULT_SETTINGS,
  });
}
