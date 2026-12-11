import {
  ApprovedLeaveInput,
  HolidayInput,
  MonthlyAttendanceReport,
  MonthlyAttendanceRowInput,
  MonthlyStaffMember,
  ShiftSettingsInput,
  buildMonthlyAttendanceData,
  parseMonthString,
} from '@repairshop/shared';
import { supabase } from '@/lib/supabase';

const BATCH_SIZE = 1000;

export async function fetchAllAttendanceForMonth(
  startDate: string,
  endDate: string,
  staffId?: string | null,
): Promise<MonthlyAttendanceRowInput[]> {
  const allRows: MonthlyAttendanceRowInput[] = [];
  let offset = 0;

  while (true) {
    let query = supabase
      .from('attendance')
      .select('*')
      .gte('date', startDate)
      .lte('date', endDate)
      .order('date', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + BATCH_SIZE - 1);

    if (staffId) {
      query = query.eq('user_id', staffId);
    }

    const { data, error } = await query;
    if (error) throw error;

    const batch = (data || []) as MonthlyAttendanceRowInput[];
    allRows.push(...batch);
    if (batch.length < BATCH_SIZE) break;
    offset += BATCH_SIZE;
  }

  return allRows;
}

export async function fetchApprovedLeavesForMonth(
  startDate: string,
  endDate: string,
  staffId?: string | null,
): Promise<ApprovedLeaveInput[]> {
  const allLeaves: ApprovedLeaveInput[] = [];
  let offset = 0;

  try {
    while (true) {
      let query = supabase
        .from('employee_leave')
        .select('user_id, leave_date, reason, status')
        .eq('status', 'approved')
        .gte('leave_date', startDate)
        .lte('leave_date', endDate)
        .order('leave_date', { ascending: true })
        .range(offset, offset + BATCH_SIZE - 1);

      if (staffId) {
        query = query.eq('user_id', staffId);
      }

      const { data, error } = await query;
      if (error) {
        console.warn('[attendanceQueries] Skipping employee_leave fetch:', error.message);
        return [];
      }

      const batch = (data || []) as ApprovedLeaveInput[];
      allLeaves.push(...batch);
      if (batch.length < BATCH_SIZE) break;
      offset += BATCH_SIZE;
    }
  } catch (err) {
    console.warn('[attendanceQueries] Failed fetching employee_leave:', err);
    return [];
  }

  return allLeaves;
}

export interface MonthAttendanceBundle {
  report: MonthlyAttendanceReport;
  staffList: MonthlyStaffMember[];
  shiftSettings: ShiftSettingsInput | null;
}

export async function fetchMonthAttendanceBundle(opts: {
  month: string;
  staffId?: string | null;
}): Promise<MonthAttendanceBundle> {
  const { month, daysInMonth } = parseMonthString(opts.month);
  const startDate = `${month}-01`;
  const endDate = `${month}-${String(daysInMonth).padStart(2, '0')}`;

  const fetchUsers = async (selectCols: string) => {
    const q = opts.staffId
      ? supabase.from('users').select(selectCols).eq('id', opts.staffId)
      : supabase.from('users').select(selectCols).neq('role', 'admin').order('name', { ascending: true });
    return q;
  };

  const [attendanceRows, leaves, holidaysRes, shiftRes, initialUsersRes] = await Promise.all([
    fetchAllAttendanceForMonth(startDate, endDate, opts.staffId),
    fetchApprovedLeavesForMonth(startDate, endDate, opts.staffId),
    supabase.from('holidays').select('date, name, is_recurring').order('date', { ascending: true }),
    supabase
      .from('shift_settings')
      .select('shift_start_time, shift_end_time, grace_minutes, half_day_hours')
      .eq('is_active', true)
      .limit(1)
      .maybeSingle(),
    fetchUsers('id, name, role, is_active, hire_date, termination_date'),
  ]);

  let usersData = initialUsersRes.data;
  if (initialUsersRes.error) {
    if (/column .* does not exist/i.test(initialUsersRes.error.message)) {
      const fallbackUsersRes = await fetchUsers('id, name, role, is_active');
      if (fallbackUsersRes.error) throw new Error(fallbackUsersRes.error.message);
      usersData = fallbackUsersRes.data;
    } else {
      throw new Error(initialUsersRes.error.message);
    }
  }

  if (holidaysRes.error) {
    console.warn('[attendanceQueries] Skipping holidays fetch:', holidaysRes.error.message);
  }
  if (shiftRes.error && shiftRes.error.code !== 'PGRST116') {
    console.warn('[attendanceQueries] Using default shift settings:', shiftRes.error.message);
  }

  const allStaff = (usersData || []) as unknown as MonthlyStaffMember[];
  const rowsUserIds = new Set(attendanceRows.map((r) => r.user_id));
  const leaveUserIds = new Set(leaves.map((l) => l.user_id));

  // Keep active staff plus any inactive staff who actually have attendance or leave records in the selected month
  const staffList = opts.staffId
    ? allStaff
    : allStaff.filter(
        (u) => u.is_active !== false || rowsUserIds.has(u.id) || leaveUserIds.has(u.id),
      );

  const shiftSettings = shiftRes.error ? null : ((shiftRes.data || null) as ShiftSettingsInput | null);
  const holidays = holidaysRes.error ? [] : ((holidaysRes.data || []) as HolidayInput[]);

  const report = buildMonthlyAttendanceData({
    month,
    staff: staffList,
    attendanceRows,
    holidays,
    approvedLeaves: leaves,
    shiftSettings,
  });

  return { report, staffList, shiftSettings };
}
