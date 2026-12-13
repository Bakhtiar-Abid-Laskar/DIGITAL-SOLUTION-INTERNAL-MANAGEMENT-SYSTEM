// Pure payroll rules shared between supabase/functions/calculate-monthly-salary and unit tests.

export type PayrollSkipCode = 'ADMIN_EXCLUDED' | 'MISSING_STAFF_RATE';

export interface PayrollSkipDecision {
  skip: boolean;
  code?: PayrollSkipCode;
  reason?: string;
}

/**
 * Returns today's calendar date (YYYY-MM-DD) in Asia/Kolkata (UTC+05:30).
 */
export function getTodayIST(now: Date = new Date()): string {
  const istMs = now.getTime() + 330 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

/**
 * Returns the last day (YYYY-MM-DD) of a YYYY-MM calendar month.
 */
export function getMonthLastDate(monthStr: string): string {
  const [y, m] = monthStr.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${monthStr}-${String(lastDay).padStart(2, '0')}`;
}

/**
 * Owner rule (#14):
 * - For the current IST calendar month, count working days and prorated month window only up to today (IST).
 * - For past months, use the full calendar month.
 * - If terminationDate is earlier than the window end, cap at terminationDate.
 */
export function resolveEffectivePayrollEndDate(params: {
  monthStr: string;
  terminationDate?: string | null;
  todayIST: string;
}): string {
  const { monthStr, terminationDate, todayIST } = params;
  const monthEnd = getMonthLastDate(monthStr);
  const currentMonthIST = todayIST.slice(0, 7);

  let effectiveEnd = monthEnd;
  if (monthStr === currentMonthIST && todayIST < monthEnd) {
    effectiveEnd = todayIST;
  }

  if (terminationDate && terminationDate < effectiveEnd) {
    effectiveEnd = terminationDate;
  }

  return effectiveEnd;
}

/**
 * Owner rule (#14):
 * Skip admins and employees who do not have a configured staff_rates row.
 */
export function shouldSkipPayrollUser(params: {
  role?: string | null;
  hasStaffRate: boolean;
}): PayrollSkipDecision {
  const normRole = (params.role || '').trim().toLowerCase();
  if (normRole === 'admin') {
    return {
      skip: true,
      code: 'ADMIN_EXCLUDED',
      reason: 'Admins are excluded from automated monthly payroll.',
    };
  }
  if (!params.hasStaffRate) {
    return {
      skip: true,
      code: 'MISSING_STAFF_RATE',
      reason: 'Missing staff_rates configuration for this staff member.',
    };
  }
  return { skip: false };
}

/**
 * Builds actionable payroll warnings for unapproved attendance or missing check-out punches.
 */
export function buildPayrollWarnings(params: {
  unapprovedAttendanceCount: number;
  missingCheckoutCount: number;
}): string[] {
  const warnings: string[] = [];
  if (params.unapprovedAttendanceCount > 0) {
    warnings.push(
      `${params.unapprovedAttendanceCount} attendance record(s) in this period are pending or rejected and excluded from payroll.`
    );
  }
  if (params.missingCheckoutCount > 0) {
    warnings.push(
      `${params.missingCheckoutCount} approved attendance day(s) are missing a check-out punch.`
    );
  }
  return warnings;
}
