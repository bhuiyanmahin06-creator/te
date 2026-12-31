export interface Folder {
  id: string;
  name: string;
  color: string;
  created_at: number;
}

export interface Snippet {
  id: string;
  folder_id: string;
  title: string;
  trigger: string;
  content: string;
  usage_count: number;
  created_at: number;
}

export interface ClipboardItem {
  id: string;
  content: string;
  pinned: number; // 0 or 1 to match SQLite schema
  created_at: number;
}

export interface AppSettings {
  trial_count: number;
  is_licensed: boolean;
  license_key: string;
  hotkey: string;
  total_chars_saved: number;
  is_paused: boolean;
  wpm: number;
}

export interface BackupPayload {
  version: string;
  exported_at: number;
  folders: Folder[];
  snippets: Snippet[];
  clipboard_history: ClipboardItem[];
  app_settings: AppSettings;
}

export type NavSection =
  | 'snippets'
  | 'playground'
  | 'clipboard'
  | 'analytics'
  | 'settings';
