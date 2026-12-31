export interface FormField {
  key: string;
  label: string;
  defaultValue: string;
}

export interface ResolveResult {
  text: string;
  cursorIndex: number | null;
  /** Number of Unicode characters AFTER `{cursor}` for Left Arrow positioning. */
  cursorOffset: number;
}

const DATE_OFFSET_REGEX = /\{date([+-]\d+)d\}/gi;
const FORM_TOKEN_REGEX = /\{form:([^}]+)\}/g;

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Formats a Date as "31 Dec, 2026".
 */
export function formatDate(date: Date): string {
  const day = pad(date.getDate());
  const month = SHORT_MONTHS[date.getMonth()];
  const year = date.getFullYear();
  return `${day} ${month}, ${year}`;
}

/**
 * Formats a Date as "02:30 PM".
 */
export function formatTime(date: Date): string {
  const hours24 = date.getHours();
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 || 12;
  return `${pad(hours12)}:${pad(date.getMinutes())} ${period}`;
}

/**
 * Extracts unique `{form:Field Name}` or `{form:Field Name:default}` placeholders.
 */
export function extractFormFields(content: string): FormField[] {
  const seen = new Set<string>();
  const fields: FormField[] = [];
  let match: RegExpExecArray | null;

  FORM_TOKEN_REGEX.lastIndex = 0;
  while ((match = FORM_TOKEN_REGEX.exec(content)) !== null) {
    const raw = match[1].trim();
    if (!raw) continue;
    const colonIdx = raw.indexOf(':');
    const label = (colonIdx === -1 ? raw : raw.slice(0, colonIdx)).trim();
    const defaultValue = colonIdx === -1 ? '' : raw.slice(colonIdx + 1).trim();
    const key = label.toLowerCase();

    if (!seen.has(key)) {
      seen.add(key);
      fields.push({ key, label, defaultValue });
    }
  }
  return fields;
}

export function hasFormFields(content: string): boolean {
  FORM_TOKEN_REGEX.lastIndex = 0;
  return FORM_TOKEN_REGEX.test(content);
}

/**
 * Calculates how many Unicode characters exist after `{cursor}`.
 */
export function countCharsAfterCursor(text: string, cursorIndex: number | null): number {
  if (cursorIndex === null || cursorIndex >= text.length) return 0;
  return Array.from(text.slice(cursorIndex)).length;
}

/**
 * Resolves `{date}`, `{time}`, `{date+Nd}`, `{date-Nd}`, `{clipboard}`, `{form:...}`, and `{cursor}`.
 */
export function resolveVariables(
  template: string,
  options: {
    clipboard?: string;
    formValues?: Record<string, string>;
    now?: Date;
  } = {}
): ResolveResult {
  const now = options.now ?? new Date();
  const clipboard = options.clipboard ?? '';
  const formValues = options.formValues ?? {};

  let output = template;

  output = output.replace(/\{date\}/gi, () => formatDate(now));
  output = output.replace(/\{time\}/gi, () => formatTime(now));
  output = output.replace(DATE_OFFSET_REGEX, (_, rawOffset: string) => {
    const days = parseInt(rawOffset, 10);
    const target = new Date(now.getTime());
    target.setDate(target.getDate() + (Number.isNaN(days) ? 0 : days));
    return formatDate(target);
  });
  output = output.replace(/\{clipboard\}/gi, () => clipboard);

  output = output.replace(FORM_TOKEN_REGEX, (_, raw: string) => {
    const trimmed = String(raw).trim();
    const colonIdx = trimmed.indexOf(':');
    const label = (colonIdx === -1 ? trimmed : trimmed.slice(0, colonIdx)).trim();
    const defaultValue = colonIdx === -1 ? '' : trimmed.slice(colonIdx + 1).trim();
    const key = label.toLowerCase();
    if (key in formValues) {
      return formValues[key];
    }
    if (label in formValues) {
      return formValues[label];
    }
    return defaultValue || `[${label}]`;
  });

  const cursorToken = '{cursor}';
  const cursorIdx = output.indexOf(cursorToken);
  if (cursorIdx !== -1) {
    output = output.replace(cursorToken, '');
    return {
      text: output,
      cursorIndex: cursorIdx,
      cursorOffset: countCharsAfterCursor(output, cursorIdx),
    };
  }

  return { text: output, cursorIndex: null, cursorOffset: 0 };
}

/**
 * Async variant that reads current system clipboard text when `{clipboard}` is present
 * and no explicit fallback string was supplied.
 */
export async function resolveVariablesAsync(
  template: string,
  options: {
    clipboard?: string;
    formValues?: Record<string, string>;
    now?: Date;
  } = {}
): Promise<ResolveResult> {
  let clipText = options.clipboard ?? '';
  if (/\{clipboard\}/i.test(template) && !clipText) {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
        clipText = (await navigator.clipboard.readText()) ?? '';
      }
    } catch {
      // Permission denied or unavailable; keep fallback empty string.
    }
  }
  return resolveVariables(template, { ...options, clipboard: clipText });
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return formatDate(new Date(timestamp));
}
