export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

export const formatDateShort = (isoString: string | null | undefined) => {
  if (!isoString) return '—';
  const date = new Date(isoString);
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'Asia/Kolkata' });
};

export function formatMonthLabel(monthStr: string): string {
  const d = new Date(monthStr + (monthStr.length === 7 ? '-01' : ''));
  return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

export function getCurrentMonth(): string {
  return getAttendanceDateIST().slice(0, 7);
}

export const getTodayDateString = () => {
  return getAttendanceDateIST();
};

export function getAttendanceDateIST(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

export function getStartOfTodayIST(): string {
  const istDateStr = getAttendanceDateIST();
  return new Date(`${istDateStr}T00:00:00.000+05:30`).toISOString();
}

export function getDateIST(date: Date): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

export const formatTime = (isoString: string | null) => {
  if (!isoString) return '--:--';
  const date = new Date(isoString);
  return date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
};

/**
 * Formats an ISO date string into a smart, human-friendly relative time
 * (e.g. "Just now", "2m ago", "1h ago", "Yesterday, 04:30 PM", "22 Aug, 10:15 AM")
 */
export function formatRelativeTime(dateInput: string | Date | number | null | undefined): string {
  if (!dateInput) return '—';
  const date = new Date(dateInput);
  if (isNaN(date.getTime())) return '—';

  const now = new Date();
  const diffMs = now.getTime() - date.getTime();

  // If time is slightly in the future or under 15 seconds ago
  if (diffMs < 15000) return 'Just now';

  const diffSecs = Math.floor(diffMs / 1000);
  if (diffSecs < 60) return `${diffSecs}s ago`;

  const diffMins = Math.floor(diffSecs / 60);
  if (diffMins < 60) return `${diffMins}m ago`;

  const diffHours = Math.floor(diffMins / 60);
  const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });

  if (diffHours < 24) {
    const isToday = date.toDateString() === now.toDateString();
    if (isToday) {
      return diffHours === 1 ? '1h ago' : `${diffHours}h ago`;
    }
  }

  // Check if yesterday
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) {
    return `Yesterday, ${timeStr}`;
  }

  // Check if current calendar year
  const isSameYear = date.getFullYear() === now.getFullYear();
  if (isSameYear) {
    const monthDay = date.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
    return `${monthDay}, ${timeStr}`;
  }

  return `${date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}, ${timeStr}`;
}

/**
 * Formats date into detailed timestamp for tooltips and audits (e.g. "22 Aug 2026, 10:30:15 AM")
 */
export function formatFullDateTime(dateInput: string | Date | number | null | undefined): string {
  if (!dateInput) return '—';
  const date = new Date(dateInput);
  if (isNaN(date.getTime())) return '—';

  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

export interface ISTDateRangeResult {
  isValid: boolean;
  error?: string;
  startUtcIso?: string;
  endUtcIso?: string;
}

/**
 * Validates strict YYYY-MM-DD calendar dates (rejects impossible dates such as 2026-02-31).
 */
export function parseValidYmdDate(ymd: string | null | undefined): string | null {
  if (typeof ymd !== 'string') return null;
  const trimmed = ymd.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return trimmed;
}

/**
 * Converts optional `YYYY-MM-DD` start/end dates into inclusive UTC ISO bounds
 * anchored to India Standard Time (`Asia/Kolkata`, +05:30).
 */
export function getISTDateRangeUTC(
  dateFrom?: string | null,
  dateTo?: string | null
): ISTDateRangeResult {
  const hasFrom = Boolean(dateFrom && dateFrom.trim());
  const hasTo = Boolean(dateTo && dateTo.trim());

  const validFrom = hasFrom ? parseValidYmdDate(dateFrom) : null;
  if (hasFrom && !validFrom) {
    return { isValid: false, error: 'Invalid From Date.' };
  }

  const validTo = hasTo ? parseValidYmdDate(dateTo) : null;
  if (hasTo && !validTo) {
    return { isValid: false, error: 'Invalid To Date.' };
  }

  if (validFrom && validTo && validFrom > validTo) {
    return { isValid: false, error: 'From Date cannot be after To Date.' };
  }

  return {
    isValid: true,
    startUtcIso: validFrom ? new Date(`${validFrom}T00:00:00.000+05:30`).toISOString() : undefined,
    endUtcIso: validTo ? new Date(`${validTo}T23:59:59.999+05:30`).toISOString() : undefined,
  };
}

export interface ISTMonthRangeResult {
  isValid: boolean;
  startUtcIso?: string;
  endExclusiveUtcIso?: string;
}

/**
 * Converts a `YYYY-MM` month selector into [startUtcIso, endExclusiveUtcIso)
 * anchored to midnight IST (+05:30). Handles year rollovers and leap years accurately.
 */
export function getISTMonthRangeUTC(monthStr: string | null | undefined): ISTMonthRangeResult {
  if (typeof monthStr !== 'string') return { isValid: false };
  const trimmed = monthStr.trim();
  const match = /^(\d{4})-(\d{2})$/.exec(trimmed);
  if (!match) return { isValid: false };

  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return { isValid: false };

  const startStr = `${match[1]}-${match[2]}-01`;
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextStr = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`;

  return {
    isValid: true,
    startUtcIso: new Date(`${startStr}T00:00:00.000+05:30`).toISOString(),
    endExclusiveUtcIso: new Date(`${nextStr}T00:00:00.000+05:30`).toISOString(),
  };
}

/**
 * Returns the IST YYYY-MM-DD key for any ISO timestamp or Date.
 */
export function getISTDateKey(dateInput: string | Date): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) return '';
  return getDateIST(d);
}

/**
 * Computes UTC ISO start timestamp `days - 1` IST calendar days ago at 00:00:00.000+05:30
 * plus ordered list of `YYYY-MM-DD` keys up to today in IST.
 */
export function getISTLastNDaysWindow(days: number): {
  startUtcIso: string;
  dateKeys: string[];
} {
  const count = Math.max(1, Math.floor(days));
  const todayIST = getAttendanceDateIST();
  const [y, m, d] = todayIST.split('-').map(Number);

  const dateKeys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const dt = new Date(Date.UTC(y, m - 1, d - i));
    const yy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    dateKeys.push(`${yy}-${mm}-${dd}`);
  }

  return {
    startUtcIso: new Date(`${dateKeys[0]}T00:00:00.000+05:30`).toISOString(),
    dateKeys,
  };
}

