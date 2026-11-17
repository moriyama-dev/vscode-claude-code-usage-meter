export const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;
export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export type WindowKind = 'session' | 'weekly' | 'model';

/** One usage limit window, such as the weekly limit or a model-specific weekly limit. */
export interface UsageWindow {
  /** Stable key, used to keep status bar items in place between updates. */
  id: string;
  kind: WindowKind;
  /** Model name for model-specific limits (for example "Fable"); empty otherwise. */
  model: string;
  /** Percentage of the limit used, 0-100 (can exceed 100). */
  percent: number;
  /** When the window resets, in epoch milliseconds. */
  resetsAt: number;
  /** Length of the window, in milliseconds. */
  lengthMs: number;
}

export interface UsageSnapshot {
  /** When Claude Code fetched these numbers, in epoch milliseconds. */
  fetchedAt: number;
  windows: UsageWindow[];
}

const KIND_ORDER: Record<WindowKind, number> = { session: 0, weekly: 1, model: 2 };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function timestamp(value: unknown): number | undefined {
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? undefined : parsed;
  }
  const seconds = finiteNumber(value);
  // Numbers are epoch seconds in Claude Code's status line payload.
  return seconds === undefined ? undefined : seconds * 1000;
}

function sortWindows(windows: UsageWindow[]): UsageWindow[] {
  return windows.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.model.localeCompare(b.model));
}

/** Reads `{ utilization, resets_at }` (or `{ percent, resets_at }`) into a window. */
function readWindow(
  value: unknown,
  kind: WindowKind,
  model: string,
  lengthMs: number,
  percentKey: string,
): UsageWindow | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const percent = finiteNumber(value[percentKey]);
  const resetsAt = timestamp(value.resets_at);
  if (percent === undefined || resetsAt === undefined) {
    return undefined;
  }
  const id = kind === 'model' ? `model:${model.toLowerCase()}` : kind;
  return { id, kind, model, percent, resetsAt, lengthMs };
}

/**
 * Extracts the usage limits that Claude Code caches in its config file
 * (`~/.claude.json`, key `cachedUsageUtilization`). Returns undefined when the
 * cache is missing or has an unexpected shape.
 */
export function parseUsageCache(config: unknown): UsageSnapshot | undefined {
  if (!isRecord(config) || !isRecord(config.cachedUsageUtilization)) {
    return undefined;
  }
  const cache = config.cachedUsageUtilization;
  const fetchedAt = finiteNumber(cache.fetchedAtMs);
  const utilization = cache.utilization;
  if (fetchedAt === undefined || !isRecord(utilization)) {
    return undefined;
  }

  const windows = new Map<string, UsageWindow>();
  const add = (window: UsageWindow | undefined) => {
    if (window && !windows.has(window.id)) {
      windows.set(window.id, window);
    }
  };

  const limits = Array.isArray(utilization.limits) ? utilization.limits.filter(isRecord) : [];
  for (const limit of limits) {
    if (limit.kind === 'weekly_all') {
      add(readWindow(limit, 'weekly', '', WEEK_MS, 'percent'));
    } else if (limit.kind === 'weekly_scoped') {
      const scope = isRecord(limit.scope) ? limit.scope : {};
      const model = isRecord(scope.model) ? scope.model.display_name : undefined;
      if (typeof model === 'string' && model.trim() !== '') {
        add(readWindow(limit, 'model', model.trim(), WEEK_MS, 'percent'));
      }
    }
  }
  add(readWindow(utilization.five_hour, 'session', '', FIVE_HOURS_MS, 'utilization'));
  add(readWindow(utilization.seven_day, 'weekly', '', WEEK_MS, 'utilization'));

  return { fetchedAt, windows: sortWindows([...windows.values()]) };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * Parses a reset time as printed by `/usage`, such as "Nov 19, 5pm (UTC)" or
 * "4:59pm (UTC)". Times without a date are taken as the next occurrence.
 */
export function parseResetTime(text: string, now: number): number | undefined {
  const match = /^(?:([A-Za-z]{3})[a-z]*\s+(\d{1,2}),?\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\s*\(UTC\)$/i.exec(
    text.trim(),
  );
  if (!match) {
    return undefined;
  }
  const [, monthName, dayText, hourText, minuteText, meridiem] = match;
  let hour = Number(hourText) % 12;
  if (meridiem.toLowerCase() === 'pm') {
    hour += 12;
  }
  const minute = minuteText ? Number(minuteText) : 0;
  const current = new Date(now);

  if (monthName === undefined) {
    let candidate = Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), current.getUTCDate(), hour, minute);
    if (candidate <= now) {
      candidate += 24 * 60 * 60 * 1000;
    }
    return candidate;
  }

  const month = MONTHS.indexOf(monthName.toLowerCase());
  if (month < 0) {
    return undefined;
  }
  const day = Number(dayText);
  let candidate = Date.UTC(current.getUTCFullYear(), month, day, hour, minute);
  // A reset is always in the future; a date that looks past belongs to next year.
  if (candidate < now - 24 * 60 * 60 * 1000) {
    candidate = Date.UTC(current.getUTCFullYear() + 1, month, day, hour, minute);
  }
  return candidate;
}

/**
 * Fallback parser for the text `/usage` prints, used only when the cached JSON
 * cannot be read. Lines look like
 * "Current week (all models): 21% used · resets Nov 19, 5pm (UTC)".
 */
export function parseUsageText(text: string, now: number): UsageSnapshot | undefined {
  const windows = new Map<string, UsageWindow>();
  const linePattern = /^Current (session|week)(?: \(([^)]+)\))?:\s*(\d+(?:\.\d+)?)% used\s*·\s*resets\s+(.+)$/i;

  for (const line of text.split(/\r?\n/)) {
    const match = linePattern.exec(line.trim());
    if (!match) {
      continue;
    }
    const [, period, qualifier, percentText, resetText] = match;
    const resetsAt = parseResetTime(resetText, now);
    if (resetsAt === undefined) {
      continue;
    }
    const percent = Number(percentText);
    let window: UsageWindow;
    if (period.toLowerCase() === 'session') {
      window = { id: 'session', kind: 'session', model: '', percent, resetsAt, lengthMs: FIVE_HOURS_MS };
    } else if (qualifier === undefined || qualifier.toLowerCase() === 'all models') {
      window = { id: 'weekly', kind: 'weekly', model: '', percent, resetsAt, lengthMs: WEEK_MS };
    } else {
      const model = qualifier.replace(/\s+only$/i, '').trim();
      window = { id: `model:${model.toLowerCase()}`, kind: 'model', model, percent, resetsAt, lengthMs: WEEK_MS };
    }
    if (!windows.has(window.id)) {
      windows.set(window.id, window);
    }
  }

  return windows.size === 0 ? undefined : { fetchedAt: now, windows: sortWindows([...windows.values()]) };
}
