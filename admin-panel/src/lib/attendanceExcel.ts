import type { Workbook, Worksheet, Borders, Cell } from 'exceljs';
import {
  DailyAttendanceCell,
  MonthlyAttendanceReport,
  formatFullDateTime,
  formatMonthLabel,
  sanitizeSpreadsheetCell,
} from '@repairshop/shared';

export interface AttendanceExportMeta {
  generatedBy?: string | null;
  staffScopeLabel?: string | null;
}

const BRAND_NAVY = 'FF14337A';
const BRAND_ACCENT = 'FF1E56CC';
const BRAND_EMERALD = 'FF047857';
const BG_ZEBRA = 'FFF8FAFC';
const BG_WHITE = 'FFFFFFFF';
const BG_TOTAL = 'FFEEF2FF';
const BG_SUBTLE = 'FFF1F5F9';
const BORDER_LIGHT = 'FFE2E8F0';
const TEXT_DARK = 'FF0F172A';
const TEXT_MUTED = 'FF475569';

const STATUS_STYLE_MAP: Record<
  string,
  { fill: string; text: string }
> = {
  Present: { fill: 'FFD1FAE5', text: 'FF065F46' },
  Halfday: { fill: 'FFFEF3C7', text: 'FF92400E' },
  Absent: { fill: 'FFFEE2E2', text: 'FF991B1B' },
  Leave: { fill: 'FFE0E7FF', text: 'FF3730A3' },
  Weekend: { fill: 'FFF1F5F9', text: 'FF64748B' },
  Holiday: { fill: 'FFE2E8F0', text: 'FF334155' },
  Upcoming: { fill: 'FFF8FAFC', text: 'FF94A3B8' },
  NotEmployed: { fill: 'FFF8FAFC', text: 'FF94A3B8' },
  NL: { fill: 'FFFFEDD5', text: 'FF9A3412' },
};

const thinBorder: Partial<Borders> = {
  top: { style: 'thin', color: { argb: BORDER_LIGHT } },
  bottom: { style: 'thin', color: { argb: BORDER_LIGHT } },
  left: { style: 'thin', color: { argb: BORDER_LIGHT } },
  right: { style: 'thin', color: { argb: BORDER_LIGHT } },
};

const headerBorder: Partial<Borders> = {
  top: { style: 'thin', color: { argb: BRAND_NAVY } },
  bottom: { style: 'medium', color: { argb: BRAND_NAVY } },
  left: { style: 'thin', color: { argb: 'FF2A4E9E' } },
  right: { style: 'thin', color: { argb: 'FF2A4E9E' } },
};

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export function formatAttendanceExportFilename(staffScope: string | null | undefined, monthStr: string): string {
  const cleanScope = (staffScope || 'All_Staff')
    .trim()
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'All_Staff';

  const m = /^(\d{4})-(\d{2})$/.exec((monthStr || '').trim());
  let monthToken = monthStr.replace(/[^A-Za-z0-9-]/g, '-');
  if (m) {
    const idx = Number(m[2]) - 1;
    const mmm = MONTHS_SHORT[idx] || m[2];
    monthToken = `${mmm}-${m[1]}`;
  }

  const raw = `Attendance_${cleanScope}_${monthToken}`;
  const safe = raw.replace(/[^A-Za-z0-9_-]/g, '_');
  return `${safe}.xlsx`;
}

function excelDateFromYmd(ymd: string): Date | string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) return sanitizeSpreadsheetCell(ymd);
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

function excelTimeFractionFromIsoIST(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const ist = new Date(d.getTime() + 330 * 60 * 1000);
  const secondsSinceMidnight =
    ist.getUTCHours() * 3600 + ist.getUTCMinutes() * 60 + ist.getUTCSeconds();
  return secondsSinceMidnight / 86400;
}

function isSafeHttpUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  return /^https?:\/\//i.test(url.trim());
}

function setSelfieLinkCell(cell: Cell, url: string | null | undefined, label: string) {
  if (isSafeHttpUrl(url)) {
    cell.value = { text: label, hyperlink: url.trim() };
    cell.font = { name: 'Arial', size: 9.5, underline: true, color: { argb: BRAND_ACCENT } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  } else {
    cell.value = '—';
    cell.font = { name: 'Arial', size: 9.5, color: { argb: 'FF94A3B8' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  }
}

function applyHeaderRowStyle(ws: Worksheet, rowNum: number, colCount: number, fillArgb = BRAND_ACCENT) {
  const row = ws.getRow(rowNum);
  row.height = 24;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: BG_WHITE } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb } };
    cell.border = headerBorder;
    cell.alignment = { vertical: 'middle', horizontal: c <= 2 ? 'left' : 'center', wrapText: true };
  }
}

function styleBanner(
  ws: Worksheet,
  lastColLetter: string,
  title: string,
  subtitle: string,
) {
  ws.mergeCells(`A1:${lastColLetter}1`);
  const tCell = ws.getCell('A1');
  tCell.value = sanitizeSpreadsheetCell(title);
  tCell.font = { name: 'Arial', size: 15, bold: true, color: { argb: BG_WHITE } };
  tCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_NAVY } };
  tCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 32;

  ws.mergeCells(`A2:${lastColLetter}2`);
  const sCell = ws.getCell('A2');
  sCell.value = sanitizeSpreadsheetCell(subtitle);
  sCell.font = { name: 'Arial', size: 9.5, italic: true, color: { argb: TEXT_MUTED } };
  sCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BG_SUBTLE } };
  sCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(2).height = 20;
}

function getMatrixCode(day: DailyAttendanceCell): { code: string; styleKey: string } {
  if (day.locationResult === 'not_at_location' && (day.status === 'Present' || day.status === 'Halfday')) {
    return { code: 'NL', styleKey: 'NL' };
  }
  switch (day.status) {
    case 'Present':
      return { code: 'P', styleKey: 'Present' };
    case 'Halfday':
      return { code: 'H', styleKey: 'Halfday' };
    case 'Absent':
      return { code: 'A', styleKey: 'Absent' };
    case 'Leave':
      return { code: 'L', styleKey: 'Leave' };
    case 'Holiday':
      return { code: 'HO', styleKey: 'Holiday' };
    case 'Weekend':
      return { code: 'WO', styleKey: 'Weekend' };
    default:
      return { code: '-', styleKey: 'Upcoming' };
  }
}

function formatDayTypeLabel(day: DailyAttendanceCell): string {
  if (day.dayType === 'holiday') {
    return day.holidayName ? `Holiday (${sanitizeSpreadsheetCell(day.holidayName)})` : 'Holiday';
  }
  if (day.dayType === 'weekend') return 'Weekend';
  return 'Working Day';
}

function formatStatusDisplay(status: DailyAttendanceCell['status']): string {
  if (status === 'Halfday') return 'Half Day';
  if (status === 'NotEmployed') return 'Not Employed';
  return status;
}

function formatLocationDisplay(day: DailyAttendanceCell): string {
  if (day.locationResult === 'at_location') return 'At Location';
  if (day.locationResult === 'not_at_location') return 'Not at Location';
  return '—';
}

function formatDecisionDisplay(day: DailyAttendanceCell): string {
  if (!day.adminDecision) return '—';
  if (day.adminDecision === 'approved') return 'Allowed';
  if (day.adminDecision === 'rejected') return 'Denied';
  return 'Pending';
}

function populateDailyLogRows(
  ws: Worksheet,
  startRow: number,
  cells: DailyAttendanceCell[],
  includeStaffCols: boolean,
) {
  let rowIdx = startRow;
  const colCount = includeStaffCols ? 15 : 13;

  cells.forEach((day, idx) => {
    const r = ws.getRow(rowIdx);
    r.height = 20;
    const zebraFill = idx % 2 === 1 ? BG_ZEBRA : BG_WHITE;
    let c = 1;

    if (includeStaffCols) {
      r.getCell(c).value = sanitizeSpreadsheetCell(day.staffName);
      r.getCell(c).alignment = { vertical: 'middle', horizontal: 'left' };
      c++;
      r.getCell(c).value = sanitizeSpreadsheetCell(day.staffRole);
      r.getCell(c).alignment = { vertical: 'middle', horizontal: 'left' };
      c++;
    }

    // Date (real Excel Date)
    const dateCell = r.getCell(c++);
    dateCell.value = excelDateFromYmd(day.date);
    dateCell.numFmt = 'dd-mmm-yyyy';
    dateCell.alignment = { vertical: 'middle', horizontal: 'center' };

    // Weekday
    const wkCell = r.getCell(c++);
    wkCell.value = day.weekday;
    wkCell.alignment = { vertical: 'middle', horizontal: 'center' };

    // Day Type
    const dtCell = r.getCell(c++);
    dtCell.value = formatDayTypeLabel(day);
    dtCell.alignment = { vertical: 'middle', horizontal: 'left' };

    // Status
    const statusColIdx = c++;
    const statusCell = r.getCell(statusColIdx);
    statusCell.value = formatStatusDisplay(day.status);
    statusCell.alignment = { vertical: 'middle', horizontal: 'center' };

    // Check-In (Excel time fraction)
    const inCell = r.getCell(c++);
    const inFrac = excelTimeFractionFromIsoIST(day.checkInTime);
    if (inFrac !== null) {
      inCell.value = inFrac;
      inCell.numFmt = 'hh:mm AM/PM';
    } else {
      inCell.value = '—';
    }
    inCell.alignment = { vertical: 'middle', horizontal: 'center' };

    // Check-Out (Excel time fraction or Missing/On Duty)
    const outCell = r.getCell(c++);
    const outFrac = excelTimeFractionFromIsoIST(day.checkOutTime);
    if (outFrac !== null) {
      outCell.value = outFrac;
      outCell.numFmt = 'hh:mm AM/PM';
    } else if (day.missingCheckOut) {
      outCell.value = 'Missing';
    } else if (day.isOpenTodayShift) {
      outCell.value = 'On Duty';
    } else {
      outCell.value = '—';
    }
    outCell.alignment = { vertical: 'middle', horizontal: 'center' };

    // Total Hours (real number 0.00)
    const hrsCell = r.getCell(c++);
    if (day.hoursWorked !== null) {
      hrsCell.value = Number(day.hoursWorked);
      hrsCell.numFmt = '0.00';
    } else {
      hrsCell.value = 0;
      hrsCell.numFmt = '0.00';
    }
    hrsCell.alignment = { vertical: 'middle', horizontal: 'right' };

    // Late
    const lateCell = r.getCell(c++);
    lateCell.value = day.lateMinutes > 0 ? `Yes (${day.lateMinutes}m)` : 'No';
    lateCell.alignment = { vertical: 'middle', horizontal: 'center' };

    // Early Out
    const earlyCell = r.getCell(c++);
    earlyCell.value = day.earlyOutMinutes > 0 ? `Yes (${day.earlyOutMinutes}m)` : 'No';
    earlyCell.alignment = { vertical: 'middle', horizontal: 'center' };

    // Location Result
    const locColIdx = c++;
    const locCell = r.getCell(locColIdx);
    locCell.value = formatLocationDisplay(day);
    locCell.alignment = { vertical: 'middle', horizontal: 'center' };

    // Admin Decision
    const decCell = r.getCell(c++);
    decCell.value = formatDecisionDisplay(day);
    decCell.alignment = { vertical: 'middle', horizontal: 'center' };

    // Selfie Hyperlinks
    setSelfieLinkCell(r.getCell(c++), day.checkInFullUrl || day.checkInThumbUrl, 'In Photo');
    setSelfieLinkCell(r.getCell(c++), day.checkOutFullUrl || day.checkOutThumbUrl, 'Out Photo');

    // Row styling & borders
    for (let col = 1; col <= colCount; col++) {
      const cell = r.getCell(col);
      cell.border = thinBorder;
      if (col !== statusColIdx && col < colCount - 1) {
        cell.font = cell.font || { name: 'Arial', size: 9.5, color: { argb: TEXT_DARK } };
        if (!cell.font.name) cell.font = { name: 'Arial', size: 9.5, color: { argb: TEXT_DARK } };
      }
      if (col !== statusColIdx) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraFill } };
      }
    }

    const stStyle = STATUS_STYLE_MAP[day.status] || STATUS_STYLE_MAP.Upcoming;
    statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: stStyle.fill } };
    statusCell.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: stStyle.text } };

    if (day.missingCheckOut) {
      outCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
      outCell.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: 'FF991B1B' } };
    }
    if (day.locationResult === 'not_at_location') {
      locCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFEDD5' } };
      locCell.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: 'FF9A3412' } };
    }

    rowIdx++;
  });
}

function makeUniqueSheetName(baseName: string, usedNames: Set<string>): string {
  const sanitized = baseName
    .replace(/[\[\]:*?\/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Staff';
  let candidate = sanitized.slice(0, 31).trim();
  let suffix = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const tail = `_${suffix}`;
    candidate = `${sanitized.slice(0, 31 - tail.length).trim()}${tail}`;
    suffix++;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

/**
 * Generates a styled multi-sheet ExcelJS Attendance Workbook:
 * 1. Summary (Company header, per-staff monthly metrics & totals)
 * 2. Daily_Log (All staff x every calendar day in IST with real Excel dates, times, numbers, hyperlinks)
 * 3. Calendar_Matrix (Compact grid of P / A / H / NL / L / WO / HO with color fills)
 * 4. Per-staff tabs (generated when staff count <= 30)
 */
export async function buildAttendanceWorkbook(
  report: MonthlyAttendanceReport,
  meta: AttendanceExportMeta = {},
): Promise<Workbook> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = (ExcelJSModule as unknown as { default?: typeof import('exceljs') }).default || ExcelJSModule;
  const wb: Workbook = new ExcelJS.Workbook();
  wb.creator = 'Digital Solution';
  wb.lastModifiedBy = meta.generatedBy || 'Digital Solution Admin';
  wb.created = new Date();
  wb.modified = new Date();

  const monthLabel = formatMonthLabel(report.month);
  const scopeLabel = meta.staffScopeLabel?.trim() || (report.staffSummaries.length === 1 ? report.staffSummaries[0].staff.name : 'All Staff');
  const generatedIst = formatFullDateTime(new Date());
  const generatedBy = meta.generatedBy?.trim() || 'Admin';
  const bannerMeta = `Month: ${monthLabel}   |   Scope: ${scopeLabel}   |   Generated: ${generatedIst} (IST)   |   By: ${generatedBy}`;

  // =========================================================================
  // SHEET 1: Summary
  // =========================================================================
  const wsSummary = wb.addWorksheet('Summary', {
    properties: { tabColor: { argb: BRAND_NAVY } },
    views: [{ state: 'frozen', xSplit: 0, ySplit: 4 }],
    pageSetup: {
      orientation: 'landscape',
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '4:4',
      margins: { left: 0.35, right: 0.35, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 },
    },
  });

  wsSummary.columns = [
    { key: 'name', width: 24 },
    { key: 'role', width: 15 },
    { key: 'workingDays', width: 14 },
    { key: 'present', width: 11 },
    { key: 'absent', width: 11 },
    { key: 'halfDays', width: 12 },
    { key: 'leaveDays', width: 11 },
    { key: 'lateCount', width: 11 },
    { key: 'earlyOutCount', width: 12 },
    { key: 'missingOut', width: 13 },
    { key: 'notAtLoc', width: 15 },
    { key: 'totalHours', width: 14 },
    { key: 'avgHours', width: 14 },
    { key: 'attendancePct', width: 15 },
  ];

  styleBanner(wsSummary, 'N', `Digital Solution — Monthly Attendance Report (${monthLabel})`, bannerMeta);
  wsSummary.getRow(3).height = 8;

  const summaryHeaders = [
    'Staff Name',
    'Role',
    'Working Days',
    'Present',
    'Absent',
    'Half Days',
    'Leave',
    'Late',
    'Early Out',
    'Missing Out',
    'Not at Location',
    'Total Hours',
    'Avg Hrs/Day',
    'Attendance %',
  ];
  summaryHeaders.forEach((h, i) => {
    wsSummary.getRow(4).getCell(i + 1).value = h;
  });
  applyHeaderRowStyle(wsSummary, 4, 14, BRAND_NAVY);
  wsSummary.autoFilter = 'A4:N4';

  let sRowIdx = 5;
  report.staffSummaries.forEach((s, idx) => {
    const r = wsSummary.getRow(sRowIdx);
    r.height = 21;
    const bg = idx % 2 === 1 ? BG_ZEBRA : BG_WHITE;

    r.getCell(1).value = sanitizeSpreadsheetCell(s.staff.name);
    r.getCell(2).value = sanitizeSpreadsheetCell(s.staff.role);
    r.getCell(3).value = s.workingDays;
    r.getCell(4).value = s.present;
    r.getCell(5).value = s.absent;
    r.getCell(6).value = s.halfDays;
    r.getCell(7).value = s.leaveDays;
    r.getCell(8).value = s.lateCount;
    r.getCell(9).value = s.earlyOutCount;
    r.getCell(10).value = s.missingCheckOutCount;
    r.getCell(11).value = s.notAtLocationCount;
    r.getCell(12).value = Number(s.totalHours.toFixed(2));
    r.getCell(13).value = Number(s.averageHoursPerDay.toFixed(2));
    r.getCell(14).value = Number((s.attendancePercentage / 100).toFixed(4));

    for (let c = 1; c <= 14; c++) {
      const cell = r.getCell(c);
      cell.font = { name: 'Arial', size: 10, color: { argb: TEXT_DARK } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.border = thinBorder;
      cell.alignment = { vertical: 'middle', horizontal: c <= 2 ? 'left' : 'right' };
      if (c >= 3 && c <= 11) cell.numFmt = '0';
      if (c === 12 || c === 13) cell.numFmt = '0.00';
      if (c === 14) {
        cell.numFmt = '0.0%';
        cell.font = {
          name: 'Arial',
          size: 10,
          bold: true,
          color: { argb: s.attendancePercentage >= 85 ? BRAND_EMERALD : s.attendancePercentage >= 60 ? 'FF92400E' : 'FF991B1B' },
        };
      }
    }
    sRowIdx++;
  });

  // Totals / Overall row
  const totRow = wsSummary.getRow(sRowIdx);
  totRow.height = 24;
  totRow.getCell(1).value = `Total / Overall (${report.totals.staffCount} staff)`;
  totRow.getCell(2).value = '—';
  totRow.getCell(3).value = report.totals.workingDays;
  totRow.getCell(4).value = report.totals.present;
  totRow.getCell(5).value = report.totals.absent;
  totRow.getCell(6).value = report.totals.halfDays;
  totRow.getCell(7).value = report.totals.leaveDays;
  totRow.getCell(8).value = report.totals.lateCount;
  totRow.getCell(9).value = report.totals.earlyOutCount;
  totRow.getCell(10).value = report.totals.missingCheckOutCount;
  totRow.getCell(11).value = report.totals.notAtLocationCount;
  totRow.getCell(12).value = Number(report.totals.totalHours.toFixed(2));
  totRow.getCell(13).value = Number(report.totals.averageHoursPerDay.toFixed(2));
  totRow.getCell(14).value = Number((report.totals.attendancePercentage / 100).toFixed(4));

  for (let c = 1; c <= 14; c++) {
    const cell = totRow.getCell(c);
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: BRAND_NAVY } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BG_TOTAL } };
    cell.border = headerBorder;
    cell.alignment = { vertical: 'middle', horizontal: c <= 2 ? 'left' : 'right' };
    if (c >= 3 && c <= 11) cell.numFmt = '0';
    if (c === 12 || c === 13) cell.numFmt = '0.00';
    if (c === 14) cell.numFmt = '0.0%';
  }

  // =========================================================================
  // SHEET 2: Daily_Log
  // =========================================================================
  const wsDaily = wb.addWorksheet('Daily_Log', {
    properties: { tabColor: { argb: BRAND_ACCENT } },
    views: [{ state: 'frozen', xSplit: 0, ySplit: 4 }],
    pageSetup: {
      orientation: 'landscape',
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '4:4',
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    },
  });

  wsDaily.columns = [
    { key: 'staffName', width: 22 },
    { key: 'staffRole', width: 14 },
    { key: 'date', width: 14 },
    { key: 'weekday', width: 10 },
    { key: 'dayType', width: 18 },
    { key: 'status', width: 13 },
    { key: 'checkIn', width: 13 },
    { key: 'checkOut', width: 13 },
    { key: 'hoursWorked', width: 12 },
    { key: 'late', width: 14 },
    { key: 'early', width: 14 },
    { key: 'location', width: 16 },
    { key: 'decision', width: 13 },
    { key: 'inSelfie', width: 13 },
    { key: 'outSelfie', width: 13 },
  ];

  styleBanner(wsDaily, 'O', `Digital Solution — Daily Attendance Log (${monthLabel})`, bannerMeta);
  wsDaily.getRow(3).height = 8;

  const dailyHeaders = [
    'Staff Name',
    'Role',
    'Date (IST)',
    'Day',
    'Schedule',
    'Status',
    'Check-In',
    'Check-Out',
    'Hours',
    'Late Arrival',
    'Early Out',
    'Location Result',
    'Admin Decision',
    'In Selfie',
    'Out Selfie',
  ];
  dailyHeaders.forEach((h, i) => {
    wsDaily.getRow(4).getCell(i + 1).value = h;
  });
  applyHeaderRowStyle(wsDaily, 4, 15, BRAND_ACCENT);
  wsDaily.autoFilter = 'A4:O4';

  const allDailyCells = report.staffSummaries.flatMap((s) => s.days);
  populateDailyLogRows(wsDaily, 5, allDailyCells, true);

  // =========================================================================
  // SHEET 3: Calendar_Matrix
  // =========================================================================
  const totalMatrixCols = 2 + report.daysInMonth + 6;
  const lastMatrixColLetter = wsSummary.getColumn(1).letter ? getColumnLetter(totalMatrixCols) : 'AM';

  const wsMatrix = wb.addWorksheet('Calendar_Matrix', {
    properties: { tabColor: { argb: BRAND_EMERALD } },
    views: [{ state: 'frozen', xSplit: 2, ySplit: 5 }],
    pageSetup: {
      orientation: 'landscape',
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '5:5',
      margins: { left: 0.25, right: 0.25, top: 0.35, bottom: 0.35, header: 0.2, footer: 0.2 },
    },
  });

  const matrixCols: Array<{ width: number }> = [{ width: 22 }, { width: 13 }];
  for (let d = 1; d <= report.daysInMonth; d++) {
    matrixCols.push({ width: 5.2 });
  }
  matrixCols.push({ width: 9 }, { width: 6 }, { width: 6 }, { width: 6 }, { width: 6 }, { width: 10 });
  wsMatrix.columns = matrixCols;

  styleBanner(wsMatrix, lastMatrixColLetter, `Digital Solution — Attendance Matrix (${monthLabel})`, bannerMeta);

  // Row 3: Legend bar
  wsMatrix.mergeCells(`A3:${lastMatrixColLetter}3`);
  const legendCell = wsMatrix.getCell('A3');
  legendCell.value = 'Legend:   P = Present   |   A = Absent   |   H = Half Day   |   L = Leave   |   NL = Not at Location   |   WO = Weekend   |   HO = Holiday   |   - = Upcoming / N/A';
  legendCell.font = { name: 'Arial', size: 9, bold: true, color: { argb: TEXT_DARK } };
  legendCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BG_TOTAL } };
  legendCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsMatrix.getRow(3).height = 20;
  wsMatrix.getRow(4).height = 6;

  // Row 5: Matrix Headers
  const hdrRow = wsMatrix.getRow(5);
  hdrRow.getCell(1).value = 'Staff Name';
  hdrRow.getCell(2).value = 'Role';
  report.dates.forEach((dt, idx) => {
    hdrRow.getCell(3 + idx).value = `${dt.dayNumber}\n${dt.weekday}`;
  });
  const tailStart = 3 + report.daysInMonth;
  ['Work Days', 'P', 'A', 'H', 'L', 'Att %'].forEach((label, idx) => {
    hdrRow.getCell(tailStart + idx).value = label;
  });
  applyHeaderRowStyle(wsMatrix, 5, totalMatrixCols, BRAND_NAVY);
  hdrRow.height = 30;

  let mRowIdx = 6;
  report.staffSummaries.forEach((s, idx) => {
    const r = wsMatrix.getRow(mRowIdx);
    r.height = 20;
    const zebraBg = idx % 2 === 1 ? BG_ZEBRA : BG_WHITE;

    r.getCell(1).value = sanitizeSpreadsheetCell(s.staff.name);
    r.getCell(1).font = { name: 'Arial', size: 9.5, bold: true, color: { argb: TEXT_DARK } };
    r.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraBg } };
    r.getCell(1).border = thinBorder;
    r.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };

    r.getCell(2).value = sanitizeSpreadsheetCell(s.staff.role);
    r.getCell(2).font = { name: 'Arial', size: 9, color: { argb: TEXT_MUTED } };
    r.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraBg } };
    r.getCell(2).border = thinBorder;
    r.getCell(2).alignment = { vertical: 'middle', horizontal: 'left' };

    s.days.forEach((day, dIdx) => {
      const cell = r.getCell(3 + dIdx);
      const { code, styleKey } = getMatrixCode(day);
      const st = STATUS_STYLE_MAP[styleKey] || STATUS_STYLE_MAP.Upcoming;
      cell.value = code;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: st.fill } };
      cell.font = { name: 'Arial', size: 9, bold: code !== '-', color: { argb: st.text } };
      cell.border = thinBorder;
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    const summaryVals = [
      s.workingDays,
      s.present,
      s.absent,
      s.halfDays,
      s.leaveDays,
      Number((s.attendancePercentage / 100).toFixed(4)),
    ];
    summaryVals.forEach((val, vIdx) => {
      const cell = r.getCell(tailStart + vIdx);
      cell.value = val;
      cell.numFmt = vIdx === 5 ? '0.0%' : '0';
      cell.font = { name: 'Arial', size: 9.5, bold: vIdx === 5, color: { argb: TEXT_DARK } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BG_SUBTLE } };
      cell.border = thinBorder;
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    });

    mRowIdx++;
  });

  // =========================================================================
  // SHEETS 4+: Per-Staff Sheets (up to 30 staff)
  // =========================================================================
  if (report.staffSummaries.length > 0 && report.staffSummaries.length <= 30) {
    const usedSheetNames = new Set(['summary', 'daily_log', 'calendar_matrix']);

    for (const s of report.staffSummaries) {
      const sheetName = makeUniqueSheetName(s.staff.name, usedSheetNames);
      const wsStaff = wb.addWorksheet(sheetName, {
        properties: { tabColor: { argb: 'FF64748B' } },
        views: [{ state: 'frozen', xSplit: 0, ySplit: 6 }],
        pageSetup: {
          orientation: 'landscape',
          paperSize: 9,
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
          printTitlesRow: '6:6',
          margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
        },
      });

      wsStaff.columns = [
        { key: 'date', width: 14 },
        { key: 'weekday', width: 10 },
        { key: 'dayType', width: 18 },
        { key: 'status', width: 13 },
        { key: 'checkIn', width: 13 },
        { key: 'checkOut', width: 13 },
        { key: 'hoursWorked', width: 12 },
        { key: 'late', width: 14 },
        { key: 'early', width: 14 },
        { key: 'location', width: 16 },
        { key: 'decision', width: 13 },
        { key: 'inSelfie', width: 13 },
        { key: 'outSelfie', width: 13 },
      ];

      styleBanner(
        wsStaff,
        'M',
        `Digital Solution — ${sanitizeSpreadsheetCell(s.staff.name)} (${sanitizeSpreadsheetCell(s.staff.role)})`,
        `Month: ${monthLabel}   |   Generated: ${generatedIst} (IST)`,
      );

      // Personal Summary Strip (Row 4)
      wsStaff.mergeCells('A4:M4');
      const sumStrip = wsStaff.getCell('A4');
      sumStrip.value = `Working Days: ${s.workingDays}   |   Present: ${s.present}   |   Absent: ${s.absent}   |   Half Day: ${s.halfDays}   |   Leave: ${s.leaveDays}   |   Late: ${s.lateCount}   |   Not at Location: ${s.notAtLocationCount}   |   Total Hours: ${s.totalHours.toFixed(2)}   |   Attendance: ${s.attendancePercentage.toFixed(1)}%`;
      sumStrip.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: BRAND_NAVY } };
      sumStrip.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BG_TOTAL } };
      sumStrip.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      wsStaff.getRow(4).height = 22;
      wsStaff.getRow(5).height = 6;

      const staffHeaders = [
        'Date (IST)',
        'Day',
        'Schedule',
        'Status',
        'Check-In',
        'Check-Out',
        'Hours',
        'Late Arrival',
        'Early Out',
        'Location Result',
        'Admin Decision',
        'In Selfie',
        'Out Selfie',
      ];
      staffHeaders.forEach((h, i) => {
        wsStaff.getRow(6).getCell(i + 1).value = h;
      });
      applyHeaderRowStyle(wsStaff, 6, 13, BRAND_ACCENT);
      wsStaff.autoFilter = 'A6:M6';

      populateDailyLogRows(wsStaff, 7, s.days, false);
    }
  }

  return wb;
}

function getColumnLetter(colNum: number): string {
  let n = colNum;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters || 'A';
}

export async function downloadAttendanceWorkbook(
  report: MonthlyAttendanceReport,
  meta: AttendanceExportMeta = {},
): Promise<string> {
  const wb = await buildAttendanceWorkbook(report, meta);
  const buffer = await wb.xlsx.writeBuffer();
  const filename = formatAttendanceExportFilename(meta.staffScopeLabel, report.month);

  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return filename;
}
