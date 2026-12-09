import { getCurrentMonth as getSharedCurrentMonthIST } from '@repairshop/shared';

export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

export function formatMonthLabel(monthStr: string): string {
  // monthStr can be "YYYY-MM" or "YYYY-MM-01"
  const normalized = monthStr.length === 7 ? `${monthStr}-01T00:00:00.000+05:30` : monthStr;
  const d = new Date(normalized);
  return d.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

export function getCurrentMonth(): string {
  return getSharedCurrentMonthIST();
}
