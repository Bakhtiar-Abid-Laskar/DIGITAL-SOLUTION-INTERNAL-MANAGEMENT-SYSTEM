import {
  buildPayrollWarnings,
  getMonthLastDate,
  getTodayIST,
  resolveEffectivePayrollEndDate,
  shouldSkipPayrollUser,
} from '../../../supabase/functions/_shared/payrollHelpers';

describe('calculate-monthly-salary payroll helpers (#14)', () => {
  it('computes today in IST even when UTC date lags behind midnight IST', () => {
    // 2026-12-13 20:00:00 UTC === 2026-12-14 01:30:00 IST
    const utcEvening = new Date('2026-12-13T20:00:00Z');
    expect(getTodayIST(utcEvening)).toBe('2026-12-14');

    // 2026-12-14 18:29:59 UTC === 2026-12-14 23:59:59 IST
    const istEndOfDay = new Date('2026-12-14T18:29:59Z');
    expect(getTodayIST(istEndOfDay)).toBe('2026-12-14');

    // 2026-12-14 18:30:00 UTC === 2026-12-15 00:00:00 IST
    const istNextDay = new Date('2026-12-14T18:30:00Z');
    expect(getTodayIST(istNextDay)).toBe('2026-12-15');
  });

  it('caps current-month working days end date at today IST, while past months use full month', () => {
    expect(getMonthLastDate('2026-02')).toBe('2026-02-28');
    expect(getMonthLastDate('2026-12')).toBe('2026-12-31');

    expect(
      resolveEffectivePayrollEndDate({
        monthStr: '2026-12',
        todayIST: '2026-12-14',
      })
    ).toBe('2026-12-14');

    expect(
      resolveEffectivePayrollEndDate({
        monthStr: '2026-11',
        todayIST: '2026-12-14',
      })
    ).toBe('2026-11-30');

    expect(
      resolveEffectivePayrollEndDate({
        monthStr: '2026-12',
        terminationDate: '2026-12-10',
        todayIST: '2026-12-14',
      })
    ).toBe('2026-12-10');
  });

  it('skips admins and staff without a staff_rates row', () => {
    expect(shouldSkipPayrollUser({ role: 'admin', hasStaffRate: true })).toEqual({
      skip: true,
      code: 'ADMIN_EXCLUDED',
      reason: 'Admins are excluded from automated monthly payroll.',
    });

    expect(shouldSkipPayrollUser({ role: 'technician', hasStaffRate: false })).toEqual({
      skip: true,
      code: 'MISSING_STAFF_RATE',
      reason: 'Missing staff_rates configuration for this staff member.',
    });

    expect(shouldSkipPayrollUser({ role: 'receptionist', hasStaffRate: true })).toEqual({
      skip: false,
    });
  });

  it('produces clear warnings when attendance is unapproved or missing checkouts', () => {
    expect(buildPayrollWarnings({ unapprovedAttendanceCount: 0, missingCheckoutCount: 0 })).toEqual([]);
    expect(buildPayrollWarnings({ unapprovedAttendanceCount: 3, missingCheckoutCount: 2 })).toEqual([
      '3 attendance record(s) in this period are pending or rejected and excluded from payroll.',
      '2 approved attendance day(s) are missing a check-out punch.',
    ]);
  });
});
