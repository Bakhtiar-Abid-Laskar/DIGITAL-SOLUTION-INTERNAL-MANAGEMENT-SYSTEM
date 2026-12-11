import { formatDate, formatTime, getAttendanceDateIST, getCurrentMonth, getDateIST } from './date';
import { getFullImageUrl, getImageThumbnailUrl } from './imageUtils';

export type DayScheduleType = 'working' | 'weekend' | 'holiday';
export type DailyAttendanceStatus =
  | 'Present'
  | 'Halfday'
  | 'Leave'
  | 'Absent'
  | 'Holiday'
  | 'Weekend'
  | 'Upcoming'
  | 'NotEmployed';

export type LocationResult = 'at_location' | 'not_at_location' | 'none';
export type AdminReviewDecision = 'pending' | 'approved' | 'rejected';

export interface ShiftSettingsInput {
  shift_start_time?: string | null;
  shift_end_time?: string | null;
  grace_minutes?: number | null;
  half_day_hours?: number | null;
}

export interface HolidayInput {
  date: string;
  name: string;
  is_recurring?: boolean | null;
}

export interface ApprovedLeaveInput {
  user_id: string;
  leave_date: string;
  leave_type?: string | null;
  reason?: string | null;
  status?: string | null;
}

export interface MonthlyStaffMember {
  id: string;
  name: string;
  role: string;
  is_active?: boolean | null;
  hire_date?: string | null;
  termination_date?: string | null;
}

export interface MonthlyAttendanceRowInput {
  id: string;
  user_id: string;
  date: string;
  status?: string | null;
  check_in_time?: string | null;
  check_out_time?: string | null;
  check_in_drive_file_id?: string | null;
  check_out_drive_file_id?: string | null;
  checkin_photo_drive_link?: string | null;
  checkout_photo_drive_link?: string | null;
  selfie_url?: string | null;
  gps_lat?: number | null;
  gps_lng?: number | null;
  check_out_gps_lat?: number | null;
  check_out_gps_lng?: number | null;
  distance_meters?: number | null;
  at_location?: boolean | null;
  low_accuracy?: boolean | null;
  review_status?: string | null;
  late_in_minutes?: number | null;
  early_hours?: number | null;
  ot_hours?: number | null;
  approval_note?: string | null;
  is_auto_marked?: boolean | null;
  auto_closed?: boolean | null;
  approved_by?: string | null;
  approved_at?: string | null;
}

export interface DailyAttendanceCell {
  key: string;
  staffId: string;
  staffName: string;
  staffRole: string;
  date: string; // YYYY-MM-DD (IST)
  dayNumber: number;
  dateLabel: string; // e.g. 05 Dec 2026
  weekday: string; // Sun, Mon, ...
  dayType: DayScheduleType;
  holidayName: string | null;
  status: DailyAttendanceStatus;
  recordId: string | null;
  checkInTime: string | null;
  checkOutTime: string | null;
  checkInTimeIST: string;
  checkOutTimeIST: string;
  hoursWorked: number | null;
  missingCheckOut: boolean;
  isOpenTodayShift: boolean;
  lateMinutes: number;
  earlyOutMinutes: number;
  otHours: number;
  locationResult: LocationResult;
  distanceMeters: number | null;
  lowAccuracy: boolean;
  adminDecision: AdminReviewDecision | null;
  gpsLat: number | null;
  gpsLng: number | null;
  checkInThumbUrl: string | null;
  checkInFullUrl: string | null;
  checkOutThumbUrl: string | null;
  checkOutFullUrl: string | null;
  leaveType: string | null;
  notes: string | null;
}

export interface StaffMonthlySummary {
  staff: MonthlyStaffMember;
  workingDays: number;
  present: number;
  absent: number;
  halfDays: number;
  leaveDays: number;
  holidayOrWeekendDays: number;
  lateCount: number;
  earlyOutCount: number;
  missingCheckOutCount: number;
  notAtLocationCount: number;
  notAtLocationPending: number;
  notAtLocationAllowed: number;
  notAtLocationDenied: number;
  totalHours: number;
  averageHoursPerDay: number;
  attendancePercentage: number;
  days: DailyAttendanceCell[];
}

export interface MonthlyAttendanceReport {
  month: string;
  year: number;
  monthNumber: number;
  daysInMonth: number;
  dates: Array<{
    date: string;
    dayNumber: number;
    weekday: string;
    dayType: DayScheduleType;
    holidayName: string | null;
  }>;
  staffSummaries: StaffMonthlySummary[];
  totals: {
    staffCount: number;
    workingDays: number;
    present: number;
    absent: number;
    halfDays: number;
    leaveDays: number;
    lateCount: number;
    earlyOutCount: number;
    missingCheckOutCount: number;
    notAtLocationCount: number;
    notAtLocationPending: number;
    notAtLocationAllowed: number;
    notAtLocationDenied: number;
    totalHours: number;
    averageHoursPerDay: number;
    attendancePercentage: number;
  };
}

const DEFAULT_SHIFT = {
  shiftStartMins: 9 * 60 + 30, // 09:30 IST
  shiftEndMins: 18 * 60 + 30, // 18:30 IST
  graceMinutes: 15,
};

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function round1(n: number): number {
  return Math.round((n + Number.EPSILON) * 10) / 10;
}

export function parseMonthString(monthStr: string | null | undefined): {
  month: string;
  year: number;
  monthNumber: number;
  daysInMonth: number;
} {
  const fallback = getCurrentMonth();
  const candidate = typeof monthStr === 'string' && /^\d{4}-\d{2}$/.test(monthStr.trim()) ? monthStr.trim() : fallback;
  const [yStr, mStr] = candidate.split('-');
  const year = Number(yStr);
  const monthNumber = Number(mStr);
  if (!Number.isFinite(year) || !Number.isFinite(monthNumber) || monthNumber < 1 || monthNumber > 12) {
    return parseMonthString(fallback);
  }
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return {
    month: `${year}-${String(monthNumber).padStart(2, '0')}`,
    year,
    monthNumber,
    daysInMonth,
  };
}

export function shiftMonthString(monthStr: string, deltaMonths: number): string {
  const { year, monthNumber } = parseMonthString(monthStr);
  const shifted = new Date(Date.UTC(year, monthNumber - 1 + deltaMonths, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}`;
}

function parseHmsToMinutes(hms: string | null | undefined, fallbackMins: number): number {
  if (!hms || typeof hms !== 'string') return fallbackMins;
  const m = /^(\d{1,2}):(\d{2})/.exec(hms.trim());
  if (!m) return fallbackMins;
  const h = Number(m[1]);
  const mins = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(mins) || h < 0 || h > 23 || mins < 0 || mins > 59) {
    return fallbackMins;
  }
  return h * 60 + mins;
}

export function getISTMinutesFromMidnight(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const istMs = d.getTime() + 330 * 60 * 1000;
  const istDate = new Date(istMs);
  return istDate.getUTCHours() * 60 + istDate.getUTCMinutes() + istDate.getUTCSeconds() / 60;
}

function normalizeReviewDecision(val: string | null | undefined): AdminReviewDecision | null {
  if (!val) return null;
  const lower = val.trim().toLowerCase();
  if (lower === 'pending' || lower === 'approved' || lower === 'rejected') {
    return lower;
  }
  return null;
}

function normalizeAttendanceRowStatus(status: string | null | undefined): DailyAttendanceStatus | null {
  if (!status) return null;
  const lower = status.trim().toLowerCase();
  if (lower === 'present') return 'Present';
  if (lower === 'halfday' || lower === 'half day' || lower === 'half_day') return 'Halfday';
  if (lower === 'leave') return 'Leave';
  if (lower === 'absent') return 'Absent';
  return null;
}

/**
 * Normalizes a Supabase timestamp or date string (`YYYY-MM-DD`) into an IST `YYYY-MM-DD` date key.
 */
function normalizeRowDateKey(rawDate: string | null | undefined, checkInIso?: string | null): string {
  if (rawDate && /^\d{4}-\d{2}-\d{2}/.test(rawDate)) {
    return rawDate.slice(0, 10);
  }
  if (checkInIso) {
    const parsed = new Date(checkInIso);
    if (!Number.isNaN(parsed.getTime())) return getDateIST(parsed);
  }
  return '';
}

export interface BuildMonthlyAttendanceParams {
  month: string;
  staff: readonly MonthlyStaffMember[];
  attendanceRows: readonly MonthlyAttendanceRowInput[];
  holidays?: readonly HolidayInput[];
  approvedLeaves?: readonly ApprovedLeaveInput[];
  shiftSettings?: ShiftSettingsInput | null;
  todayIST?: string;
}

/**
 * Generates a complete, gap-free IST monthly attendance calendar and summary report
 * across every calendar day (`01`..`lastDay`) for each staff member.
 */
export function buildMonthlyAttendanceData(params: BuildMonthlyAttendanceParams): MonthlyAttendanceReport {
  const { month, year, monthNumber, daysInMonth } = parseMonthString(params.month);
  const todayIST = params.todayIST && /^\d{4}-\d{2}-\d{2}$/.test(params.todayIST)
    ? params.todayIST
    : getAttendanceDateIST();

  const shiftStartMins = parseHmsToMinutes(params.shiftSettings?.shift_start_time, DEFAULT_SHIFT.shiftStartMins);
  const shiftEndMins = parseHmsToMinutes(params.shiftSettings?.shift_end_time, DEFAULT_SHIFT.shiftEndMins);
  const graceMinutes =
    typeof params.shiftSettings?.grace_minutes === 'number' && Number.isFinite(params.shiftSettings.grace_minutes)
      ? Math.max(0, params.shiftSettings.grace_minutes)
      : DEFAULT_SHIFT.graceMinutes;

  // Holiday lookup by exact YYYY-MM-DD and recurring MM-DD
  const exactHolidays = new Map<string, string>();
  const recurringHolidays = new Map<string, string>();
  for (const h of params.holidays || []) {
    if (!h?.date) continue;
    const ymd = h.date.slice(0, 10);
    exactHolidays.set(ymd, h.name || 'Holiday');
    if (h.is_recurring && ymd.length >= 10) {
      recurringHolidays.set(ymd.slice(5, 10), h.name || 'Holiday');
    }
  }

  // Approved leaves lookup by `${user_id}::${YYYY-MM-DD}`
  const leaveMap = new Map<string, ApprovedLeaveInput>();
  for (const leave of params.approvedLeaves || []) {
    if (!leave?.user_id || !leave?.leave_date) continue;
    if (leave.status && leave.status.trim().toLowerCase() !== 'approved') continue;
    leaveMap.set(`${leave.user_id}::${leave.leave_date.slice(0, 10)}`, leave);
  }

  // Attendance rows lookup by `${user_id}::${YYYY-MM-DD}`
  const attendanceMap = new Map<string, MonthlyAttendanceRowInput>();
  for (const row of params.attendanceRows || []) {
    if (!row?.user_id) continue;
    const ymd = normalizeRowDateKey(row.date, row.check_in_time);
    if (!ymd) continue;
    attendanceMap.set(`${row.user_id}::${ymd}`, row);
  }

  // Build canonical IST day descriptors for every day in the month
  const dates: MonthlyAttendanceReport['dates'] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const date = `${month}-${String(d).padStart(2, '0')}`;
    const dow = new Date(Date.UTC(year, monthNumber - 1, d)).getUTCDay();
    const weekday = WEEKDAYS_SHORT[dow];
    const holidayName = exactHolidays.get(date) ?? recurringHolidays.get(date.slice(5, 10)) ?? null;
    const dayType: DayScheduleType = holidayName ? 'holiday' : dow === 0 ? 'weekend' : 'working';
    dates.push({ date, dayNumber: d, weekday, dayType, holidayName });
  }

  const sortedStaff = [...params.staff].sort((a, b) => a.name.localeCompare(b.name));

  const staffSummaries: StaffMonthlySummary[] = sortedStaff.map((member) => {
    const hireDate = member.hire_date ? member.hire_date.slice(0, 10) : null;
    const termDate = member.termination_date ? member.termination_date.slice(0, 10) : null;

    let workingDays = 0;
    let present = 0;
    let absent = 0;
    let halfDays = 0;
    let leaveDays = 0;
    let holidayOrWeekendDays = 0;
    let lateCount = 0;
    let earlyOutCount = 0;
    let missingCheckOutCount = 0;
    let notAtLocationCount = 0;
    let notAtLocationPending = 0;
    let notAtLocationAllowed = 0;
    let notAtLocationDenied = 0;
    let totalHours = 0;
    let daysWithLoggedHours = 0;

    const days: DailyAttendanceCell[] = dates.map(({ date, dayNumber, weekday, dayType, holidayName }) => {
      const key = `${member.id}::${date}`;
      const row = attendanceMap.get(key);
      const leave = leaveMap.get(key);
      const isBeforeHire = Boolean(hireDate && date < hireDate);
      const isAfterTerm = Boolean(termDate && date > termDate);
      const outsideEmployment = isBeforeHire || isAfterTerm;

      const dateLabel = formatDate(`${date}T00:00:00+05:30`);

      if (dayType === 'working' && !outsideEmployment && date <= todayIST) {
        workingDays++;
      } else if (dayType !== 'working') {
        holidayOrWeekendDays++;
      }

      if (row) {
        const normalizedStatus = normalizeAttendanceRowStatus(row.status);
        const hasCheckIn = Boolean(row.check_in_time);
        const hasCheckOut = Boolean(row.check_out_time);

        const status: DailyAttendanceStatus =
          normalizedStatus || (hasCheckIn ? 'Present' : 'Absent');

        let hoursWorked: number | null = null;
        if (row.check_in_time && row.check_out_time) {
          const diffMs = new Date(row.check_out_time).getTime() - new Date(row.check_in_time).getTime();
          if (Number.isFinite(diffMs) && diffMs > 0) {
            hoursWorked = round2(diffMs / 3_600_000);
            totalHours = round2(totalHours + hoursWorked);
            daysWithLoggedHours++;
          }
        }

        const missingCheckOut = Boolean(hasCheckIn && !hasCheckOut && (date < todayIST || row.auto_closed));
        const isOpenTodayShift = Boolean(hasCheckIn && !hasCheckOut && !row.auto_closed && date === todayIST);

        const checkInMins = getISTMinutesFromMidnight(row.check_in_time);
        const checkOutMins = getISTMinutesFromMidnight(row.check_out_time);

        const storedLate = Number(row.late_in_minutes || 0);
        let lateMinutes = 0;
        if (storedLate > 0) {
          lateMinutes = Math.round(storedLate);
        } else if (checkInMins !== null && checkInMins > shiftStartMins + graceMinutes) {
          lateMinutes = Math.round(checkInMins - shiftStartMins);
        }

        const storedEarlyMins = Number(row.early_hours || 0) > 0 ? Math.round(Number(row.early_hours) * 60) : 0;
        let earlyOutMinutes = 0;
        if (storedEarlyMins > 0) {
          earlyOutMinutes = storedEarlyMins;
        } else if (checkOutMins !== null && checkOutMins < shiftEndMins) {
          earlyOutMinutes = Math.round(shiftEndMins - checkOutMins);
        }

        const otHours = round2(Math.max(0, Number(row.ot_hours || 0)));

        const hasLocationEvidence = hasCheckIn || (row.gps_lat !== null && row.gps_lat !== undefined);
        const locationResult: LocationResult = !hasLocationEvidence
          ? 'none'
          : row.at_location
            ? 'at_location'
            : 'not_at_location';

        const adminDecision =
          locationResult !== 'none' || row.review_status
            ? normalizeReviewDecision(row.review_status)
            : null;

        if (status === 'Present') present++;
        else if (status === 'Halfday') halfDays++;
        else if (status === 'Leave') leaveDays++;
        else if (status === 'Absent' && !outsideEmployment) absent++;

        if (lateMinutes > 0 && (status === 'Present' || status === 'Halfday')) lateCount++;
        if (earlyOutMinutes > 0 && (status === 'Present' || status === 'Halfday')) earlyOutCount++;
        if (missingCheckOut) missingCheckOutCount++;

        if (locationResult === 'not_at_location' && (status === 'Present' || status === 'Halfday')) {
          notAtLocationCount++;
          if (adminDecision === 'approved') notAtLocationAllowed++;
          else if (adminDecision === 'rejected') notAtLocationDenied++;
          else notAtLocationPending++;
        }

        const rawInPhoto = row.checkin_photo_drive_link || row.check_in_drive_file_id || row.selfie_url || null;
        const rawOutPhoto = row.checkout_photo_drive_link || row.check_out_drive_file_id || null;

        return {
          key,
          staffId: member.id,
          staffName: member.name,
          staffRole: member.role,
          date,
          dayNumber,
          dateLabel,
          weekday,
          dayType,
          holidayName,
          status,
          recordId: row.id,
          checkInTime: row.check_in_time || null,
          checkOutTime: row.check_out_time || null,
          checkInTimeIST: formatTime(row.check_in_time || null),
          checkOutTimeIST: hasCheckOut ? formatTime(row.check_out_time || null) : missingCheckOut ? 'Missing' : isOpenTodayShift ? 'On Duty' : '--:--',
          hoursWorked,
          missingCheckOut,
          isOpenTodayShift,
          lateMinutes,
          earlyOutMinutes,
          otHours,
          locationResult,
          distanceMeters: row.distance_meters ?? null,
          lowAccuracy: Boolean(row.low_accuracy),
          adminDecision,
          gpsLat: row.gps_lat ?? null,
          gpsLng: row.gps_lng ?? null,
          checkInThumbUrl: getImageThumbnailUrl(rawInPhoto, 400),
          checkInFullUrl: getFullImageUrl(rawInPhoto),
          checkOutThumbUrl: getImageThumbnailUrl(rawOutPhoto, 400),
          checkOutFullUrl: getFullImageUrl(rawOutPhoto),
          leaveType: null,
          notes: row.approval_note || (row.is_auto_marked ? 'Auto-marked' : null),
        };
      }

      // No attendance row exists for this staff + date
      let status: DailyAttendanceStatus;
      if (outsideEmployment) {
        status = 'NotEmployed';
      } else if (leave) {
        status = 'Leave';
        leaveDays++;
      } else if (dayType === 'holiday') {
        status = 'Holiday';
      } else if (dayType === 'weekend') {
        status = 'Weekend';
      } else if (date > todayIST) {
        status = 'Upcoming';
      } else {
        status = 'Absent';
        absent++;
      }

      return {
        key,
        staffId: member.id,
        staffName: member.name,
        staffRole: member.role,
        date,
        dayNumber,
        dateLabel,
        weekday,
        dayType,
        holidayName,
        status,
        recordId: null,
        checkInTime: null,
        checkOutTime: null,
        checkInTimeIST: '--:--',
        checkOutTimeIST: '--:--',
        hoursWorked: null,
        missingCheckOut: false,
        isOpenTodayShift: false,
        lateMinutes: 0,
        earlyOutMinutes: 0,
        otHours: 0,
        locationResult: 'none',
        distanceMeters: null,
        lowAccuracy: false,
        adminDecision: null,
        gpsLat: null,
        gpsLng: null,
        checkInThumbUrl: null,
        checkInFullUrl: null,
        checkOutThumbUrl: null,
        checkOutFullUrl: null,
        leaveType: leave?.leave_type || null,
        notes: leave?.reason || holidayName || null,
      };
    });

    const averageHoursPerDay = daysWithLoggedHours > 0 ? round2(totalHours / daysWithLoggedHours) : 0;
    const attendancePercentage =
      workingDays > 0 ? Math.min(100, round1(((present + halfDays * 0.5) / workingDays) * 100)) : 0;

    return {
      staff: member,
      workingDays,
      present,
      absent,
      halfDays,
      leaveDays,
      holidayOrWeekendDays,
      lateCount,
      earlyOutCount,
      missingCheckOutCount,
      notAtLocationCount,
      notAtLocationPending,
      notAtLocationAllowed,
      notAtLocationDenied,
      totalHours,
      averageHoursPerDay,
      attendancePercentage,
      days,
    };
  });

  // Aggregate totals across all staff
  const totals = staffSummaries.reduce(
    (acc, s) => {
      acc.workingDays += s.workingDays;
      acc.present += s.present;
      acc.absent += s.absent;
      acc.halfDays += s.halfDays;
      acc.leaveDays += s.leaveDays;
      acc.lateCount += s.lateCount;
      acc.earlyOutCount += s.earlyOutCount;
      acc.missingCheckOutCount += s.missingCheckOutCount;
      acc.notAtLocationCount += s.notAtLocationCount;
      acc.notAtLocationPending += s.notAtLocationPending;
      acc.notAtLocationAllowed += s.notAtLocationAllowed;
      acc.notAtLocationDenied += s.notAtLocationDenied;
      acc.totalHours = round2(acc.totalHours + s.totalHours);
      return acc;
    },
    {
      staffCount: staffSummaries.length,
      workingDays: 0,
      present: 0,
      absent: 0,
      halfDays: 0,
      leaveDays: 0,
      lateCount: 0,
      earlyOutCount: 0,
      missingCheckOutCount: 0,
      notAtLocationCount: 0,
      notAtLocationPending: 0,
      notAtLocationAllowed: 0,
      notAtLocationDenied: 0,
      totalHours: 0,
      averageHoursPerDay: 0,
      attendancePercentage: 0,
    },
  );

  const totalWorkedDays = staffSummaries.reduce(
    (sum, s) => sum + s.days.filter((d) => d.hoursWorked !== null && d.hoursWorked > 0).length,
    0,
  );
  totals.averageHoursPerDay = totalWorkedDays > 0 ? round2(totals.totalHours / totalWorkedDays) : 0;
  totals.attendancePercentage =
    totals.workingDays > 0
      ? Math.min(100, round1(((totals.present + totals.halfDays * 0.5) / totals.workingDays) * 100))
      : 0;

  return {
    month,
    year,
    monthNumber,
    daysInMonth,
    dates,
    staffSummaries,
    totals,
  };
}
