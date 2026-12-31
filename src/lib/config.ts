export const APP_NAME = 'TypeFlow';
export const APP_VERSION = '1.0.0';
export const DB_PATH = 'sqlite:typeflow.db';
export const GUMROAD_PRODUCT_ID = 'YOUR_GUMROAD_PRODUCT_ID';
export const FREE_TRIAL_LIMIT = 50;
export const DEFAULT_HOTKEY = 'Ctrl+Shift+Space';
export const DEFAULT_WPM = 40;
export const CHARS_PER_MIN = 200;
export const MAX_UNPINNED_CLIPBOARD = 100;
export const ROLLING_BUFFER_LENGTH = 32;

export const FOLDER_COLORS = [
  '#2563EB', // Cobalt
  '#0D9488', // Teal
  '#7C3AED', // Violet
  '#D97706', // Amber
  '#E11D48', // Rose
  '#475569', // Slate
];

export const VARIABLE_HELPERS = [
  { token: '{date}', label: '+ Date', hint: 'Current date (e.g., 31 Dec, 2026)' },
  { token: '{time}', label: '+ Time', hint: 'Current time (e.g., 02:30 PM)' },
  { token: '{date+7d}', label: '+ Date +7d', hint: 'Date math offset (e.g., {date+7d} or {date-3d})' },
  { token: '{clipboard}', label: '+ Clipboard', hint: 'Insert current clipboard text' },
  { token: '{form:Field Name}', label: '+ Form Field', hint: 'Prompt fill-in input before paste' },
  { token: '{cursor}', label: '+ Cursor', hint: 'Position cursor here after paste' },
] as const;
