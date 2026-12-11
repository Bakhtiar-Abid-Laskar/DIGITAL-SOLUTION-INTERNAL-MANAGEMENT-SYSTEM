import {
  buildMonthlyAttendanceData,
  shiftMonthString,
} from './attendanceMonth';

describe('attendanceMonth', () => {
  it('shifts YYYY-MM strings cleanly across year boundaries', () => {
    expect(shiftMonthString('2026-12', 1)).toBe('2027-01');
    expect(shiftMonthString('2026-01', -1)).toBe('2025-12');
    expect(shiftMonthString('2026-03', -1)).toBe('2026-02');
  });

  it('builds every IST calendar day of the month with weekends, holidays, approved leaves, missing check-outs, and geofence review states', () => {
    // December 2026 has 31 days; Dec 6, 13, 20, 27 are Sundays.
    const report = buildMonthlyAttendanceData({
      month: '2026-12',
      todayIST: '2026-12-10',
      staff: [
        { id: 'u1', name: 'Aman Kumar', role: 'technician', is_active: true },
        { id: 'u2', name: 'Riya Sharma', role: 'receptionist', is_active: true },
      ],
      holidays: [
        { date: '2026-12-25', name: 'Christmas', is_recurring: true },
      ],
      approvedLeaves: [
        { user_id: 'u1', leave_date: '2026-12-03', leave_type: 'casual', reason: 'Family event', status: 'approved' },
      ],
      shiftSettings: {
        shift_start_time: '09:30:00',
        shift_end_time: '18:30:00',
        grace_minutes: 15,
        half_day_hours: 4.5,
      },
      attendanceRows: [
        // Dec 1: Aman Present on time, full shift, at location
        {
          id: 'att-1',
          user_id: 'u1',
          date: '2026-12-01',
          status: 'Present',
          check_in_time: '2026-12-01T04:00:00.000Z', // 09:30 IST
          check_out_time: '2026-12-01T13:15:00.000Z', // 18:45 IST -> 9.25h
          at_location: true,
          review_status: 'approved',
          checkin_photo_drive_link: 'https://drive.google.com/file/d/1234567890abcdefghij123/view',
        },
        // Dec 2: Aman Late (10:15 IST -> 45 mins late), early out (17:30 IST -> 60 mins early), Not at Location (pending)
        {
          id: 'att-2',
          user_id: 'u1',
          date: '2026-12-02',
          status: 'Halfday',
          check_in_time: '2026-12-02T04:45:00.000Z', // 10:15 IST
          check_out_time: '2026-12-02T12:00:00.000Z', // 17:30 IST -> 7.25h
          at_location: false,
          review_status: 'pending',
        },
        // Dec 4: Aman Missing Check-out (past date), Out of Bounds (rejected)
        {
          id: 'att-3',
          user_id: 'u1',
          date: '2026-12-04',
          status: 'Present',
          check_in_time: '2026-12-04T04:05:00.000Z', // 09:35 IST (within 15m grace)
          check_out_time: null,
          at_location: false,
          review_status: 'rejected',
        },
        // Dec 5: Aman At Location False row but auto-marked Absent without check-in -> must NOT count as Not at Location
        {
          id: 'att-4',
          user_id: 'u1',
          date: '2026-12-05',
          status: 'Absent',
          check_in_time: null,
          at_location: false,
          is_auto_marked: true,
        },
        // Dec 10 (today): Aman checked in without check-out yet -> open shift today, NOT missingCheckOut
        {
          id: 'att-5',
          user_id: 'u1',
          date: '2026-12-10',
          status: 'Present',
          check_in_time: '2026-12-10T04:00:00.000Z',
          check_out_time: null,
          at_location: true,
          review_status: 'approved',
        },
      ],
    });

    expect(report.daysInMonth).toBe(31);
    expect(report.dates).toHaveLength(31);
    expect(report.dates[5]).toMatchObject({ date: '2026-12-06', weekday: 'Sun', dayType: 'weekend' });
    expect(report.dates[24]).toMatchObject({ date: '2026-12-25', dayType: 'holiday', holidayName: 'Christmas' });

    const aman = report.staffSummaries[0];
    expect(aman.staff.name).toBe('Aman Kumar');
    expect(aman.days).toHaveLength(31);

    // Working days from Dec 1..Dec 10 excluding Sun Dec 6 = 9 working days
    expect(aman.workingDays).toBe(9);
    expect(aman.present).toBe(3); // Dec 1, 4, 10
    expect(aman.halfDays).toBe(1); // Dec 2
    expect(aman.leaveDays).toBe(1); // Dec 3
    expect(aman.absent).toBe(4); // Dec 5 (row), Dec 7, Dec 8, Dec 9 (unmarked)
    expect(aman.lateCount).toBe(1); // Dec 2
    expect(aman.earlyOutCount).toBe(1); // Dec 2
    expect(aman.missingCheckOutCount).toBe(1); // Dec 4 only (Dec 10 is today's active shift)
    expect(aman.notAtLocationCount).toBe(2); // Dec 2 + Dec 4 (Dec 5 auto-absent excluded)
    expect(aman.notAtLocationPending).toBe(1);
    expect(aman.notAtLocationDenied).toBe(1);
    expect(aman.totalHours).toBe(16.5); // 9.25 + 7.25
    expect(aman.averageHoursPerDay).toBe(8.25);

    const dec2 = aman.days[1];
    expect(dec2.lateMinutes).toBe(45);
    expect(dec2.earlyOutMinutes).toBe(60);
    expect(dec2.locationResult).toBe('not_at_location');
    expect(dec2.adminDecision).toBe('pending');

    const dec11 = aman.days[10];
    expect(dec11.status).toBe('Upcoming');

    const dec25 = aman.days[24];
    expect(dec25.status).toBe('Holiday');

    // Riya has zero records -> all 9 past/today working days marked Absent
    const riya = report.staffSummaries[1];
    expect(riya.staff.name).toBe('Riya Sharma');
    expect(riya.present).toBe(0);
    expect(riya.absent).toBe(9);
  });
});
