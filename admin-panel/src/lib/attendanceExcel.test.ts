import ExcelJS from 'exceljs';
import { buildMonthlyAttendanceData } from '@repairshop/shared';
import {
  buildAttendanceWorkbook,
  formatAttendanceExportFilename,
} from './attendanceExcel';

describe('attendanceExcel', () => {
  it('formats sanitized filenames matching Attendance_<StaffScope>_<MMM-YYYY>.xlsx', () => {
    expect(formatAttendanceExportFilename('All Staff', '2026-12')).toBe(
      'Attendance_All_Staff_Dec-2026.xlsx',
    );
    expect(formatAttendanceExportFilename('Aman / Kumar * (Tech)', '2026-03')).toBe(
      'Attendance_Aman_Kumar_Tech_Mar-2026.xlsx',
    );
  });

  it('builds Summary, Daily_Log, Calendar_Matrix, and per-staff sheets with round-trip ExcelJS read-back verification', async () => {
    const report = buildMonthlyAttendanceData({
      month: '2026-12',
      todayIST: '2026-12-10',
      staff: [
        { id: 'u1', name: '=CMD() Aman', role: 'technician', is_active: true },
        { id: 'u2', name: 'Zero Records Staff', role: 'receptionist', is_active: true },
      ],
      holidays: [{ date: '2026-12-25', name: '+Holiday', is_recurring: true }],
      attendanceRows: [
        {
          id: 'a1',
          user_id: 'u1',
          date: '2026-12-01',
          status: 'Present',
          check_in_time: '2026-12-01T04:00:00.000Z',
          check_out_time: '2026-12-01T13:00:00.000Z',
          at_location: true,
          review_status: 'approved',
          checkin_photo_drive_link: 'https://drive.google.com/file/d/1234567890abcdefghij123/view',
        },
        {
          id: 'a2',
          user_id: 'u1',
          date: '2026-12-02',
          status: 'Halfday',
          check_in_time: '2026-12-02T05:00:00.000Z',
          check_out_time: null,
          at_location: false,
          review_status: 'pending',
        },
      ],
    });

    const wb = await buildAttendanceWorkbook(report, {
      generatedBy: 'Admin User',
      staffScopeLabel: 'All Staff',
    });

    // Write to buffer and read back via ExcelJS to guarantee valid OOXML output
    const buffer = await wb.xlsx.writeBuffer();
    const readBack = new ExcelJS.Workbook();
    await readBack.xlsx.load(buffer as ArrayBuffer);

    expect(readBack.worksheets.map((s) => s.name)).toEqual([
      'Summary',
      'Daily_Log',
      'Calendar_Matrix',
      '=CMD() Aman',
      'Zero Records Staff',
    ]);

    const summary = readBack.getWorksheet('Summary')!;
    // Formula-injection sanitization applied to staff name
    expect(summary.getCell('A5').value).toBe("'=CMD() Aman");
    expect(typeof summary.getCell('L5').value).toBe('number');
    expect(summary.getCell('L5').value).toBe(9);
    expect(summary.getCell('N5').numFmt).toBe('0.0%');

    const dailyLog = readBack.getWorksheet('Daily_Log')!;
    // 2 staff * 31 days = 62 rows starting at row 5
    expect(dailyLog.getCell('A5').value).toBe("'=CMD() Aman");
    expect(dailyLog.getCell('C5').value instanceof Date).toBe(true);
    expect(dailyLog.getCell('C5').numFmt).toBe('dd-mmm-yyyy');
    const g5Val = dailyLog.getCell('G5').value as Date;
    expect(g5Val instanceof Date).toBe(true);
    expect(g5Val.getUTCHours()).toBe(9);
    expect(g5Val.getUTCMinutes()).toBe(30);
    expect(dailyLog.getCell('G5').numFmt).toBe('hh:mm AM/PM');
    expect(dailyLog.getCell('H6').value).toBe('Missing');
    expect(dailyLog.getCell('L6').value).toBe('Not at Location');
    expect(dailyLog.getCell('M6').value).toBe('Pending');
    expect(dailyLog.getCell('N5').hyperlink).toContain('drive.google.com/thumbnail');

    const matrix = readBack.getWorksheet('Calendar_Matrix')!;
    // Dec 1 Present = P, Dec 2 Not at Location = NL, Dec 6 Sunday = WO, Dec 25 Holiday = HO
    expect(matrix.getCell('C6').value).toBe('P');
    expect(matrix.getCell('D6').value).toBe('NL');
    expect(matrix.getCell('H6').value).toBe('WO');
    expect(matrix.getCell('AA6').value).toBe('HO');
  });

  it('skips per-staff tabs cleanly when staff count exceeds 30', async () => {
    const staff = Array.from({ length: 31 }, (_, i) => ({
      id: `s-${i}`,
      name: `Staff ${i + 1}`,
      role: 'technician',
      is_active: true,
    }));
    const report = buildMonthlyAttendanceData({
      month: '2026-12',
      todayIST: '2026-12-05',
      staff,
      attendanceRows: [],
    });

    const wb = await buildAttendanceWorkbook(report);
    expect(wb.worksheets.map((s) => s.name)).toEqual([
      'Summary',
      'Daily_Log',
      'Calendar_Matrix',
    ]);
  });
});
