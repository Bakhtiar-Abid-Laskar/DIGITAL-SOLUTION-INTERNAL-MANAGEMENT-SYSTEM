"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import Image from "next/image";
import dynamic from "next/dynamic";
import { supabase } from "@/lib/supabase";
import {
  Attendance,
  DailyAttendanceCell,
  MonthlyAttendanceReport,
  StaffMonthlySummary,
  escapePostgrestLike,
  formatMonthLabel,
  formatTime,
  getAttendanceDateIST,
  getCurrentMonth,
  getFullImageUrl,
  getISTDateRangeUTC,
  getImageThumbnailUrl,
  sanitizeSearchTerm,
  shiftMonthString,
  useDebounceValue,
} from "@repairshop/shared";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  MapPin,
  AlertCircle,
  Users,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { SearchFilterBar, FILTER_FIELD_CLASSES } from "@/components/common/SearchFilterBar";
import { Card } from "@/components/common/Card";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { Modal } from "@/components/common/Modal";
import { Tabs } from "@/components/common/Tabs";
import { useToast } from "@/components/common/ToastProvider";
import { useAuth } from "@/context/AuthContext";
import { DataTable, DataTableColumn } from "@/components/common/DataTable";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { Pagination } from "@/components/common/Pagination";
import { exportAttendanceToCSV } from "@/utils/csv";
import { formatDate } from "@/utils/formatDate";
import { fetchMonthAttendanceBundle } from "@/lib/attendanceQueries";
import { downloadAttendanceWorkbook } from "@/lib/attendanceExcel";

const StaffAttendanceDrawer = dynamic(
  () => import("@/components/attendance/StaffAttendanceDrawer").then((mod) => mod.StaffAttendanceDrawer),
  { ssr: false }
);

type AttendanceRecord = Attendance & {
  users: { name: string; role: string; id: string };
  checkInSelfieThumbUrl?: string | null;
  checkInSelfieFullUrl?: string | null;
  checkOutSelfieThumbUrl?: string | null;
  checkOutSelfieFullUrl?: string | null;
  check_in_drive_file_id?: string | null;
  check_out_drive_file_id?: string | null;
  checkin_photo_drive_link?: string | null;
  checkout_photo_drive_link?: string | null;
  at_location?: boolean;
  low_accuracy?: boolean;
  review_status?: string;
};

type ViewTab = "monthly" | "logs";
type MonthlyDayFilter =
  | "all"
  | "Present"
  | "Absent"
  | "Halfday"
  | "Leave"
  | "not_at_location"
  | "late"
  | "missing_out";

const getDailyStatusBadgeVariant = (status: DailyAttendanceCell["status"]) => {
  switch (status) {
    case "Present":
      return "success" as const;
    case "Halfday":
      return "warning" as const;
    case "Absent":
      return "danger" as const;
    case "Leave":
      return "accent" as const;
    default:
      return "neutral" as const;
  }
};

function SelfieThumbnail({
  thumbUrl,
  fullUrl,
  alt,
  onPreview,
}: {
  thumbUrl?: string | null;
  fullUrl?: string | null;
  alt: string;
  onPreview: (img: { url: string; label: string }) => void;
}) {
  if (!thumbUrl) {
    return (
      <div
        className="w-10 h-10 rounded-md bg-admin-bg-subtle flex items-center justify-center border border-admin-border text-admin-text-muted"
        title={`No ${alt} selfie`}
      >
        <ImageIcon size={16} />
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onPreview({ url: fullUrl || thumbUrl, label: alt })}
      className="relative w-11 h-11 rounded-md overflow-hidden border border-admin-border-control hover:opacity-85 transition-opacity cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent"
      title={`View ${alt} selfie`}
      aria-label={`View ${alt} selfie`}
    >
      <Image src={thumbUrl} alt={alt} width={44} height={44} className="w-full h-full object-cover" unoptimized />
      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
        <ImageIcon size={12} className="text-white" />
      </div>
    </button>
  );
}

export default function AttendancePage() {
  const { showToast } = useToast();
  const { profile, sessionUser } = useAuth();

  const [activeTab, setActiveTab] = useState<ViewTab>("monthly");

  // ── Monthly Sheet state ────────────────────────────────────────────────────
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonth());
  const [selectedStaffId, setSelectedStaffId] = useState<string>("all");
  const [monthlySearch, setMonthlySearch] = useState("");
  const [monthlyDayFilter, setMonthlyDayFilter] = useState<MonthlyDayFilter>("all");
  const [monthlyReport, setMonthlyReport] = useState<MonthlyAttendanceReport | null>(null);
  const [monthlyLoading, setMonthlyLoading] = useState(true);
  const [monthlyError, setMonthlyError] = useState<string | null>(null);
  const [monthlyExporting, setMonthlyExporting] = useState(false);
  const monthlyReqSeqRef = useRef(0);

  // ── Daily Check-In Logs state ─────────────────────────────────────────────
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [logsLoading, setLogsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("All");
  const [reviewFilter, setReviewFilter] = useState("All");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearchQuery = useDebounceValue(searchQuery, 300);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const logsReqSeqRef = useRef(0);
  const PAGE_SIZE = 15;
  const [logsExporting, setLogsExporting] = useState(false);

  // ── Modals & Drawer ───────────────────────────────────────────────────────
  const [previewImage, setPreviewImage] = useState<{ url: string; label: string } | null>(null);
  const [drawerStaff, setDrawerStaff] = useState<{ id: string; name: string; role: string } | null>(null);

  // ── Load Monthly Attendance Bundle ────────────────────────────────────────
  const fetchMonthly = useCallback(async () => {
    const reqId = ++monthlyReqSeqRef.current;
    try {
      const bundle = await fetchMonthAttendanceBundle({ month: selectedMonth });
      if (reqId !== monthlyReqSeqRef.current) return;
      setMonthlyError(null);
      setMonthlyReport(bundle.report);
    } catch (err) {
      if (reqId !== monthlyReqSeqRef.current) return;
      const msg =
        err instanceof Error
          ? err.message
          : (err as { message?: string } | null)?.message || "Failed to load monthly attendance.";
      setMonthlyError(msg);
      showToast(msg, "error");
      setMonthlyReport(null);
    } finally {
      if (reqId === monthlyReqSeqRef.current) {
        setMonthlyLoading(false);
      }
    }
  }, [selectedMonth, showToast]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(async () => {
      if (cancelled) return;
      setMonthlyLoading(true);
      await fetchMonthly();
    });
    return () => {
      cancelled = true;
    };
  }, [fetchMonthly]);

  // ── Load Daily Check-In Logs ──────────────────────────────────────────────
  const executeFilteredAttendanceQuery = useCallback(
    async (opts: { from?: number; to?: number; limit?: number }) => {
      const rangeCheck = getISTDateRangeUTC(dateFrom, dateTo);
      if (!rangeCheck.isValid) {
        throw new Error(rangeCheck.error || "Invalid date range.");
      }

      let query = supabase
        .from("attendance")
        .select(
          `
          *,
          users!attendance_user_id_fkey(name, role, id)
        `,
          { count: "exact" },
        )
        .order("date", { ascending: false })
        .order("check_in_time", { ascending: false });

      if (statusFilter !== "All") query = query.eq("status", statusFilter);

      if (reviewFilter === "Pending") query = query.eq("review_status", "pending");
      else if (reviewFilter === "Approved") query = query.eq("review_status", "approved");
      else if (reviewFilter === "Rejected") query = query.eq("review_status", "rejected");

      if (dateFrom.trim()) query = query.gte("date", dateFrom.trim());
      if (dateTo.trim()) query = query.lte("date", dateTo.trim());

      const cleanSearch = sanitizeSearchTerm(debouncedSearchQuery);
      if (cleanSearch) {
        const escaped = escapePostgrestLike(cleanSearch);
        const { data: matchedUsers, error: userSearchErr } = await supabase
          .from("users")
          .select("id")
          .ilike("name", `%${escaped}%`);
        if (userSearchErr) throw userSearchErr;

        const ids = matchedUsers?.map((u) => u.id) || [];
        if (ids.length === 0) {
          return { data: [] as unknown[], count: 0 };
        }
        query = query.in("user_id", ids);
      }

      if (typeof opts.from === "number" && typeof opts.to === "number") {
        query = query.range(opts.from, opts.to);
      } else if (typeof opts.limit === "number") {
        query = query.limit(opts.limit);
      }

      const { data, error, count } = await query;
      if (error) throw error;
      return { data: data || [], count };
    },
    [statusFilter, reviewFilter, dateFrom, dateTo, debouncedSearchQuery],
  );

  const fetchLogs = useCallback(async () => {
    const reqId = ++logsReqSeqRef.current;
    try {
      const from = (currentPage - 1) * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      const { data, count } = await executeFilteredAttendanceQuery({ from, to });
      if (reqId !== logsReqSeqRef.current) return;

      const enriched = data.map((raw) => {
        const item = raw as unknown as AttendanceRecord;
        const rawIn = item.checkin_photo_drive_link || item.check_in_drive_file_id || item.selfie_url;
        const rawOut = item.checkout_photo_drive_link || item.check_out_drive_file_id;
        return {
          ...item,
          checkInSelfieThumbUrl: getImageThumbnailUrl(rawIn, 400),
          checkInSelfieFullUrl: getFullImageUrl(rawIn),
          checkOutSelfieThumbUrl: getImageThumbnailUrl(rawOut, 400),
          checkOutSelfieFullUrl: getFullImageUrl(rawOut),
        };
      });

      setRecords(enriched);
      if (typeof count === "number") setTotalPages(Math.ceil(count / PAGE_SIZE) || 1);
    } catch (err) {
      if (reqId !== logsReqSeqRef.current) return;
      const msg = err instanceof Error ? err.message : "Failed to fetch attendance data.";
      setRecords([]);
      setTotalPages(1);
      showToast(msg, "error");
    } finally {
      if (reqId === logsReqSeqRef.current) {
        setLogsLoading(false);
      }
    }
  }, [executeFilteredAttendanceQuery, currentPage, showToast]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(async () => {
      if (cancelled) return;
      setLogsLoading(true);
      await fetchLogs();
    });
    return () => {
      cancelled = true;
    };
  }, [fetchLogs]);

  // ── Admin Review Action (Allow / Deny / Re-review) ────────────────────────
  const handleReviewAction = async (
    id: string,
    newStatus: "approved" | "rejected" | "pending",
  ) => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const nowIso = new Date().toISOString();
      const { error } = await supabase
        .from("attendance")
        .update({
          review_status: newStatus,
          approved_by: user?.id,
          approved_at: nowIso,
        })
        .eq("id", id);
      if (error) throw error;

      showToast(`Record marked as ${newStatus}`, "success");
      setRecords((prev) =>
        prev.map((r) =>
          r.id === id ? { ...r, review_status: newStatus, approved_by: user?.id, approved_at: nowIso } : r,
        ),
      );
      await fetchMonthly();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to update review status.";
      showToast(`Failed to update review status: ${msg}`, "error");
    }
  };

  // ── Derived Monthly Views & Export Payload ────────────────────────────────
  const filteredStaffSummaries = useMemo(() => {
    if (!monthlyReport) return [];
    const term = monthlySearch.trim().toLowerCase();
    return monthlyReport.staffSummaries.filter((s) => {
      if (selectedStaffId !== "all" && s.staff.id !== selectedStaffId) return false;
      if (term && !s.staff.name.toLowerCase().includes(term) && !s.staff.role.toLowerCase().includes(term)) {
        return false;
      }
      return true;
    });
  }, [monthlyReport, monthlySearch, selectedStaffId]);

  const selectedStaffSummary: StaffMonthlySummary | null = useMemo(() => {
    if (!monthlyReport || selectedStaffId === "all") return null;
    return monthlyReport.staffSummaries.find((s) => s.staff.id === selectedStaffId) || null;
  }, [monthlyReport, selectedStaffId]);

  const filteredStaffDays: DailyAttendanceCell[] = useMemo(() => {
    if (!selectedStaffSummary) return [];
    if (monthlyDayFilter === "all") return selectedStaffSummary.days;
    return selectedStaffSummary.days.filter((d) => {
      if (monthlyDayFilter === "not_at_location") return d.locationResult === "not_at_location";
      if (monthlyDayFilter === "late") return d.lateMinutes > 0;
      if (monthlyDayFilter === "missing_out") return d.missingCheckOut;
      return d.status === monthlyDayFilter;
    });
  }, [selectedStaffSummary, monthlyDayFilter]);

  const activeSummaryHeader = useMemo(() => {
    if (selectedStaffSummary) {
      return {
        workingDays: selectedStaffSummary.workingDays,
        present: selectedStaffSummary.present,
        absent: selectedStaffSummary.absent,
        halfDays: selectedStaffSummary.halfDays,
        leaveDays: selectedStaffSummary.leaveDays,
        lateCount: selectedStaffSummary.lateCount,
        earlyOutCount: selectedStaffSummary.earlyOutCount,
        missingOutCount: selectedStaffSummary.missingCheckOutCount,
        notAtLoc: selectedStaffSummary.notAtLocationCount,
        notAtLocPending: selectedStaffSummary.notAtLocationPending,
        notAtLocAllowed: selectedStaffSummary.notAtLocationAllowed,
        notAtLocDenied: selectedStaffSummary.notAtLocationDenied,
        totalHours: selectedStaffSummary.totalHours,
        avgHours: selectedStaffSummary.averageHoursPerDay,
        attendancePct: selectedStaffSummary.attendancePercentage,
      };
    }

    const total = monthlyReport?.totals;
    return {
      workingDays: total?.workingDays ?? 0,
      present: total?.present ?? 0,
      absent: total?.absent ?? 0,
      halfDays: total?.halfDays ?? 0,
      leaveDays: total?.leaveDays ?? 0,
      lateCount: total?.lateCount ?? 0,
      earlyOutCount: total?.earlyOutCount ?? 0,
      missingOutCount: total?.missingCheckOutCount ?? 0,
      notAtLoc: total?.notAtLocationCount ?? 0,
      notAtLocPending: total?.notAtLocationPending ?? 0,
      notAtLocAllowed: total?.notAtLocationAllowed ?? 0,
      notAtLocDenied: total?.notAtLocationDenied ?? 0,
      totalHours: total?.totalHours ?? 0,
      avgHours: total?.averageHoursPerDay ?? 0,
      attendancePct: total?.attendancePercentage ?? 0,
    };
  }, [monthlyReport, selectedStaffSummary]);

  const handleExportMonthlyExcel = async () => {
    if (!monthlyReport) return;
    setMonthlyExporting(true);
    try {
      const exportSummaries = selectedStaffSummary
        ? [selectedStaffSummary]
        : filteredStaffSummaries;

      const scopedReport: MonthlyAttendanceReport = {
        ...monthlyReport,
        staffSummaries: exportSummaries,
        totals: {
          staffCount: exportSummaries.length,
          workingDays: exportSummaries.reduce((a, b) => a + b.workingDays, 0),
          present: exportSummaries.reduce((a, b) => a + b.present, 0),
          absent: exportSummaries.reduce((a, b) => a + b.absent, 0),
          halfDays: exportSummaries.reduce((a, b) => a + b.halfDays, 0),
          leaveDays: exportSummaries.reduce((a, b) => a + b.leaveDays, 0),
          lateCount: exportSummaries.reduce((a, b) => a + b.lateCount, 0),
          earlyOutCount: exportSummaries.reduce((a, b) => a + b.earlyOutCount, 0),
          missingCheckOutCount: exportSummaries.reduce((a, b) => a + b.missingCheckOutCount, 0),
          notAtLocationCount: exportSummaries.reduce((a, b) => a + b.notAtLocationCount, 0),
          notAtLocationPending: exportSummaries.reduce((a, b) => a + b.notAtLocationPending, 0),
          notAtLocationAllowed: exportSummaries.reduce((a, b) => a + b.notAtLocationAllowed, 0),
          notAtLocationDenied: exportSummaries.reduce((a, b) => a + b.notAtLocationDenied, 0),
          totalHours: Number(exportSummaries.reduce((a, b) => a + b.totalHours, 0).toFixed(2)),
          averageHoursPerDay: activeSummaryHeader.avgHours,
          attendancePercentage: activeSummaryHeader.attendancePct,
        },
      };

      const staffScopeLabel = selectedStaffSummary
        ? selectedStaffSummary.staff.name
        : monthlySearch.trim()
          ? `Filtered_${monthlySearch.trim()}`
          : "All_Staff";

      const generatedBy = profile?.name || sessionUser?.email || "Admin";
      const filename = await downloadAttendanceWorkbook(scopedReport, {
        staffScopeLabel,
        generatedBy,
      });
      showToast(`Exported ${filename}`, "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to export Excel workbook.";
      showToast(msg, "error");
    } finally {
      setMonthlyExporting(false);
    }
  };

  const handleExportLogsCSV = async () => {
    setLogsExporting(true);
    try {
      const { data } = await executeFilteredAttendanceQuery({ limit: 5000 });
      if (!data || data.length === 0) {
        showToast("No attendance records match the current filters.", "info");
        return;
      }
      const nowIST = getAttendanceDateIST();
      exportAttendanceToCSV(data, `repairshop_attendance_logs_${nowIST}.csv`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to export CSV.";
      showToast(`Failed to export data: ${msg}`, "error");
    } finally {
      setLogsExporting(false);
    }
  };

  // ── Shared Actions ────────────────────────────────────────────────────────
  const handlePreviewImage = useCallback((img: { url: string; label: string }) => {
    setPreviewImage(img);
  }, []);

  const renderReviewControls = (
    recordId: string,
    reviewStatus: string | null | undefined,
  ) =>
    reviewStatus === "pending" ? (
      <div className="flex flex-wrap justify-end gap-1.5">
        <Button
          size="sm"
          variant="primary"
          className="text-xs px-2.5"
          onClick={() => handleReviewAction(recordId, "approved")}
        >
          Allow
        </Button>
        <Button
          size="sm"
          variant="danger"
          className="text-xs px-2.5"
          onClick={() => handleReviewAction(recordId, "rejected")}
        >
          Deny
        </Button>
      </div>
    ) : (
      <div className="flex flex-col items-end gap-1">
        <Badge variant={reviewStatus === "approved" ? "success" : "danger"} className="capitalize">
          {reviewStatus === "approved" ? "Allowed" : reviewStatus === "rejected" ? "Denied" : reviewStatus || "Allowed"}
        </Badge>
        <button
          type="button"
          onClick={() => handleReviewAction(recordId, "pending")}
          className="text-xs text-admin-text-muted hover:text-admin-text-primary underline flex items-center gap-1 cursor-pointer"
        >
          <Clock size={10} /> Re-review
        </button>
      </div>
    );

  // ── Table Columns: Monthly Staff Summary Overview ─────────────────────────
  const staffSummaryColumns: DataTableColumn<StaffMonthlySummary>[] = [
    {
      key: "staff",
      header: "Staff",
      width: "w-[20%]",
      cell: (row) => (
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => setDrawerStaff({ id: row.staff.id, name: row.staff.name, role: row.staff.role })}
            className="font-semibold text-admin-accent hover:underline text-left cursor-pointer block max-w-full truncate"
            title={`Open ${row.staff.name} monthly drawer`}
          >
            {row.staff.name}
          </button>
          <div className="text-xs text-admin-text-muted capitalize truncate">{row.staff.role}</div>
        </div>
      ),
    },
    {
      key: "present",
      header: "P / A / H / L",
      width: "w-[20%]",
      cell: (row) => (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <Badge variant="success">P: {row.present}</Badge>
          <Badge variant="danger">A: {row.absent}</Badge>
          {row.halfDays > 0 && <Badge variant="warning">H: {row.halfDays}</Badge>}
          {row.leaveDays > 0 && <Badge variant="accent">L: {row.leaveDays}</Badge>}
        </div>
      ),
    },
    {
      key: "workDays",
      header: "Work Days",
      width: "w-[10%]",
      align: "center",
      cell: (row) => (
        <span className="font-semibold text-admin-text-primary tabular-nums">{row.workingDays}</span>
      ),
    },
    {
      key: "punctuality",
      header: "Late / Missing Out",
      width: "w-[16%]",
      cell: (row) => (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-admin-text-secondary">Late: {row.lateCount}</span>
          {row.missingCheckOutCount > 0 && (
            <Badge variant="danger">{row.missingCheckOutCount} no out</Badge>
          )}
        </div>
      ),
    },
    {
      key: "location",
      header: "Not at Location",
      width: "w-[14%]",
      cell: (row) =>
        row.notAtLocationCount === 0 ? (
          <Badge variant="success">All Valid</Badge>
        ) : (
          <div className="flex flex-col gap-0.5 items-start">
            <Badge variant={row.notAtLocationPending > 0 ? "warning" : "danger"}>
              {row.notAtLocationCount} out
            </Badge>
            {row.notAtLocationPending > 0 && (
              <span className="text-[11px] text-admin-pending-fg font-semibold">
                {row.notAtLocationPending} pending
              </span>
            )}
          </div>
        ),
    },
    {
      key: "hours",
      header: "Hours & %",
      width: "w-[12%]",
      cell: (row) => (
        <div className="text-xs">
          <p className="font-semibold text-admin-text-primary tabular-nums">{row.totalHours.toFixed(1)}h</p>
          <p className="text-admin-text-muted tabular-nums">
            {row.averageHoursPerDay.toFixed(1)}h/d · {row.attendancePercentage.toFixed(0)}%
          </p>
        </div>
      ),
    },
    {
      key: "action",
      header: "Calendar",
      width: "w-[8%]",
      align: "right",
      cell: (row) => (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setSelectedStaffId(row.staff.id);
            setMonthlyDayFilter("all");
          }}
        >
          View Days
        </Button>
      ),
    },
  ];

  // ── Table Columns: Selected Staff Full-Month Calendar ─────────────────────
  const monthlyCalendarColumns: DataTableColumn<DailyAttendanceCell>[] = [
    {
      key: "date",
      header: "Date (IST)",
      width: "w-[16%]",
      cell: (day) => (
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-md bg-admin-bg-subtle border border-admin-border flex flex-col items-center justify-center shrink-0">
            <span className="text-[10px] font-bold text-admin-text-muted uppercase leading-none">
              {day.weekday}
            </span>
            <span className="text-xs font-extrabold text-admin-text-primary leading-tight">
              {day.dayNumber}
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-admin-text-primary truncate">{day.dateLabel}</p>
            <p className="text-[11px] text-admin-text-muted truncate">
              {day.holidayName ? day.holidayName : day.dayType === "weekend" ? "Weekly Off" : "Working Day"}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      width: "w-[18%]",
      cell: (day) => (
        <div className="flex flex-wrap items-center gap-1">
          <Badge variant={getDailyStatusBadgeVariant(day.status)}>
            {day.status === "Halfday" ? "Half Day" : day.status === "NotEmployed" ? "N/A" : day.status}
          </Badge>
          {day.lateMinutes > 0 && <Badge variant="warning">Late {day.lateMinutes}m</Badge>}
          {day.earlyOutMinutes > 0 && <Badge variant="warning">Early {day.earlyOutMinutes}m</Badge>}
          {day.missingCheckOut && (
            <Badge variant="danger">
              <AlertCircle size={11} className="mr-1" /> Missing Out
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: "times",
      header: "In / Out (IST) & Hours",
      width: "w-[22%]",
      cell: (day) => (
        <div className="space-y-0.5 text-xs">
          <div className="font-mono text-admin-text-secondary">
            IN {day.checkInTimeIST} · OUT {day.checkOutTimeIST}
          </div>
          <div className="text-admin-text-muted">
            {day.hoursWorked !== null ? `${day.hoursWorked.toFixed(2)} hrs worked` : day.notes || "—"}
          </div>
        </div>
      ),
    },
    {
      key: "selfies",
      header: "Selfies",
      width: "w-[14%]",
      align: "center",
      cell: (day) => (
        <div className="flex gap-1.5 justify-center">
          <SelfieThumbnail
            thumbUrl={day.checkInThumbUrl}
            fullUrl={day.checkInFullUrl}
            alt={`${day.staffName} Check In (${day.dateLabel})`}
            onPreview={handlePreviewImage}
          />
          <SelfieThumbnail
            thumbUrl={day.checkOutThumbUrl}
            fullUrl={day.checkOutFullUrl}
            alt={`${day.staffName} Check Out (${day.dateLabel})`}
            onPreview={handlePreviewImage}
          />
        </div>
      ),
    },
    {
      key: "location",
      header: "Location",
      width: "w-[16%]",
      cell: (day) =>
        day.locationResult === "none" ? (
          <span className="text-xs text-admin-text-muted">—</span>
        ) : (
          <div className="flex flex-col gap-1 items-start">
            <Badge variant={day.locationResult === "at_location" ? "success" : "danger"}>
              {day.locationResult === "at_location" ? "At Location" : "Not at Location"}
            </Badge>
            {day.lowAccuracy && <Badge variant="warning">Weak GPS</Badge>}
            {day.gpsLat !== null && day.gpsLng !== null && (
              <a
                href={`https://www.google.com/maps?q=${day.gpsLat},${day.gpsLng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-admin-accent-text hover:underline inline-flex items-center gap-1"
              >
                <MapPin size={11} /> Map
              </a>
            )}
          </div>
        ),
    },
    {
      key: "actions",
      header: "Decision",
      width: "w-[14%]",
      align: "right",
      cell: (day) =>
        day.recordId && (day.locationResult === "not_at_location" || day.adminDecision) ? (
          renderReviewControls(day.recordId, day.adminDecision)
        ) : (
          <span className="text-xs text-admin-text-muted">—</span>
        ),
    },
  ];

  // ── Table Columns: Daily Check-In Logs ────────────────────────────────────
  const logsColumns: DataTableColumn<AttendanceRecord>[] = [
    {
      key: "staff",
      header: "Staff",
      width: "w-[20%]",
      cell: (record) => (
        <div className="min-w-0">
          <button
            type="button"
            onClick={() =>
              setDrawerStaff({ id: record.users.id, name: record.users.name, role: record.users.role })
            }
            className="font-semibold text-admin-accent hover:underline text-left cursor-pointer block max-w-full truncate"
            title={record.users.name}
          >
            {record.users.name}
          </button>
          <div className="text-xs text-admin-text-muted capitalize truncate">{record.users.role}</div>
        </div>
      ),
    },
    {
      key: "date",
      header: "Date & Status",
      width: "w-[18%]",
      cell: (record) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <CalendarDays size={13} className="text-admin-text-muted shrink-0" />
            <span className="text-admin-text-primary font-medium text-xs truncate">
              {formatDate(record.date)}
            </span>
          </div>
          <Badge
            variant={
              record.status === "Present"
                ? "success"
                : record.status === "Halfday"
                  ? "warning"
                  : record.status === "Leave"
                    ? "accent"
                    : "danger"
            }
            className="mt-1"
          >
            {record.status}
          </Badge>
        </div>
      ),
    },
    {
      key: "times",
      header: "In / Out (IST)",
      width: "w-[16%]",
      cell: (record) => (
        <div className="space-y-1 text-xs">
          <div className="flex items-center gap-1.5 text-admin-text-secondary">
            <span className="w-7 font-semibold text-admin-text-muted">IN</span>
            <span className="font-mono">{formatTime(record.check_in_time || null)}</span>
          </div>
          <div className="flex items-center gap-1.5 text-admin-text-secondary">
            <span className="w-7 font-semibold text-admin-text-muted">OUT</span>
            <span className="font-mono">{formatTime(record.check_out_time || null)}</span>
          </div>
        </div>
      ),
    },
    {
      key: "selfies",
      header: "Selfies",
      width: "w-[14%]",
      align: "center",
      cell: (record) => (
        <div className="flex gap-1.5 justify-center">
          <SelfieThumbnail
            thumbUrl={record.checkInSelfieThumbUrl}
            fullUrl={record.checkInSelfieFullUrl}
            alt="Check In"
            onPreview={handlePreviewImage}
          />
          <SelfieThumbnail
            thumbUrl={record.checkOutSelfieThumbUrl}
            fullUrl={record.checkOutSelfieFullUrl}
            alt="Check Out"
            onPreview={handlePreviewImage}
          />
        </div>
      ),
    },
    {
      key: "location",
      header: "Location",
      width: "w-[18%]",
      hideBelow: "lg",
      cell: (record) => (
        <div className="flex flex-col gap-1 items-start min-w-0">
          <Badge variant={record.at_location ? "success" : "danger"}>
            {record.at_location ? "At Location" : "Not at Location"}
          </Badge>
          {record.low_accuracy && <Badge variant="warning">Weak GPS</Badge>}
          {record.gps_lat && record.gps_lng && (
            <a
              href={`https://www.google.com/maps?q=${record.gps_lat},${record.gps_lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-admin-accent-text hover:underline flex items-center gap-1 mt-0.5"
            >
              <MapPin size={11} /> Map
            </a>
          )}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      width: "w-[14%]",
      align: "right",
      cell: (record) => renderReviewControls(record.id, record.review_status),
    },
  ];

  const currentISTMonth = getCurrentMonth();
  const isCurrentOrFutureMonth = selectedMonth >= currentISTMonth;

  return (
    <div className="space-y-5 w-full max-w-full min-w-0">
      <PageHeader
        title="Attendance Monitoring"
        description="Complete IST monthly attendance calendars, selfie verification, geofence review, and multi-sheet Excel reports."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {activeTab === "logs" && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportLogsCSV}
                isLoading={logsExporting}
                leftIcon={<Download size={14} />}
              >
                Export Logs CSV
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              onClick={handleExportMonthlyExcel}
              isLoading={monthlyExporting}
              disabled={!monthlyReport || monthlyLoading}
              leftIcon={<FileSpreadsheet size={15} />}
            >
              Export Excel (.xlsx)
            </Button>
          </div>
        }
      />

      <Tabs
        items={[
          { id: "monthly", label: "Monthly Calendar & Summary", icon: <CalendarDays size={15} /> },
          { id: "logs", label: "Daily Check-In Logs", icon: <Users size={15} /> },
        ]}
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as ViewTab)}
      />

      {activeTab === "monthly" ? (
        <div className="space-y-5 min-w-0">
          {/* Monthly Filter & Navigator Bar */}
          <SearchFilterBar
            searchQuery={monthlySearch}
            onSearchChange={setMonthlySearch}
            searchPlaceholder="Filter staff by name or role..."
            showClearButton={Boolean(
              monthlySearch || selectedStaffId !== "all" || monthlyDayFilter !== "all" || selectedMonth !== currentISTMonth,
            )}
            onClearFilters={() => {
              setMonthlySearch("");
              setSelectedStaffId("all");
              setMonthlyDayFilter("all");
              if (selectedMonth !== currentISTMonth) {
                setMonthlyLoading(true);
                setSelectedMonth(currentISTMonth);
              }
            }}
          >
            {/* Month Prev / Picker / Next */}
            <div className="flex items-center gap-1.5 w-full sm:w-auto min-w-0">
              <button
                type="button"
                onClick={() => {
                  setMonthlyLoading(true);
                  setSelectedMonth((prev) => shiftMonthString(prev, -1));
                }}
                className="min-w-[40px] h-11 sm:h-10 rounded-md border border-admin-border-control bg-admin-bg-surface hover:bg-admin-bg-subtle flex items-center justify-center text-admin-text-secondary cursor-pointer shrink-0"
                title="Previous month"
                aria-label="Previous month"
              >
                <ChevronLeft size={16} />
              </button>
              <div className={FILTER_FIELD_CLASSES.month}>
                <Input
                  type="month"
                  value={selectedMonth}
                  max={currentISTMonth}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    if (!nextVal) return;
                    setMonthlyLoading(true);
                    setSelectedMonth(nextVal);
                  }}
                  className="h-11 sm:h-10 w-full text-sm"
                  aria-label="Select attendance month"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setMonthlyLoading(true);
                  setSelectedMonth((prev) => shiftMonthString(prev, 1));
                }}
                disabled={isCurrentOrFutureMonth}
                className="min-w-[40px] h-11 sm:h-10 rounded-md border border-admin-border-control bg-admin-bg-surface hover:bg-admin-bg-subtle flex items-center justify-center text-admin-text-secondary cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                title="Next month"
                aria-label="Next month"
              >
                <ChevronRight size={16} />
              </button>
            </div>

            {/* Staff Selector */}
            <div className={FILTER_FIELD_CLASSES.select}>
              <Select
                value={selectedStaffId}
                onChange={(e) => {
                  setSelectedStaffId(e.target.value);
                  setMonthlyDayFilter("all");
                }}
                className="h-11 sm:h-10 w-full text-sm"
                aria-label="Select staff member"
              >
                <option value="all">All Staff ({monthlyReport?.staffSummaries.length ?? 0})</option>
                {(monthlyReport?.staffSummaries || []).map((s) => (
                  <option key={s.staff.id} value={s.staff.id}>
                    {s.staff.name} ({s.staff.role})
                  </option>
                ))}
              </Select>
            </div>

            {/* Single-Staff Day Filter */}
            {selectedStaffId !== "all" && (
              <div className={FILTER_FIELD_CLASSES.select}>
                <Select
                  value={monthlyDayFilter}
                  onChange={(e) => setMonthlyDayFilter(e.target.value as MonthlyDayFilter)}
                  className="h-11 sm:h-10 w-full text-sm"
                  aria-label="Filter days in month"
                >
                  <option value="all">All Calendar Days</option>
                  <option value="Present">Present Only</option>
                  <option value="Absent">Absent Only</option>
                  <option value="Halfday">Half Day Only</option>
                  <option value="Leave">Leave Only</option>
                  <option value="not_at_location">Not at Location</option>
                  <option value="late">Late Arrivals</option>
                  <option value="missing_out">Missing Check-Out</option>
                </Select>
              </div>
            )}
          </SearchFilterBar>

          {/* Month Summary Header */}
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 min-w-0">
                {selectedStaffSummary && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelectedStaffId("all");
                      setMonthlyDayFilter("all");
                    }}
                  >
                    <ChevronLeft size={14} className="mr-1" /> All Staff
                  </Button>
                )}
                <h2 className="text-sm font-bold text-admin-text-primary truncate">
                  {selectedStaffSummary
                    ? `${selectedStaffSummary.staff.name} — ${formatMonthLabel(selectedMonth)} Summary`
                    : `All Staff Overview — ${formatMonthLabel(selectedMonth)}`}
                </h2>
              </div>
              <span className="text-xs font-medium text-admin-text-muted">
                Attendance Rate: <strong className="text-admin-text-primary">{activeSummaryHeader.attendancePct.toFixed(1)}%</strong>
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5">
              <div className="rounded-lg border border-admin-border bg-admin-bg-subtle p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-admin-text-muted">Work Days</p>
                <p className="text-xl font-bold text-admin-text-primary tabular-nums mt-0.5">
                  {activeSummaryHeader.workingDays}
                </p>
              </div>
              <div className="rounded-lg border border-admin-success-border bg-admin-completed-bg p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-admin-completed-fg">Present</p>
                <p className="text-xl font-bold text-admin-completed-fg tabular-nums mt-0.5">
                  {activeSummaryHeader.present}
                </p>
              </div>
              <div className="rounded-lg border border-admin-danger-border bg-admin-urgent-bg p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-admin-urgent-fg">Absent</p>
                <p className="text-xl font-bold text-admin-urgent-fg tabular-nums mt-0.5">
                  {activeSummaryHeader.absent}
                </p>
              </div>
              <div className="rounded-lg border border-admin-warning-border bg-admin-pending-bg p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-admin-pending-fg">Half / Leave</p>
                <p className="text-xl font-bold text-admin-pending-fg tabular-nums mt-0.5">
                  {activeSummaryHeader.halfDays} / {activeSummaryHeader.leaveDays}
                </p>
              </div>
              <div className="rounded-lg border border-admin-border bg-admin-bg-subtle p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-admin-text-muted">Late</p>
                <p className="text-xl font-bold text-admin-text-primary tabular-nums mt-0.5">
                  {activeSummaryHeader.lateCount}
                </p>
                <p className="text-[11px] text-admin-text-muted">Early: {activeSummaryHeader.earlyOutCount}</p>
              </div>
              <div className="rounded-lg border border-admin-border bg-admin-bg-subtle p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-admin-text-muted">Not at Loc</p>
                <p className="text-xl font-bold text-admin-text-primary tabular-nums mt-0.5">
                  {activeSummaryHeader.notAtLoc}
                </p>
                <p className="text-[11px] text-admin-text-muted">
                  {activeSummaryHeader.notAtLocPending}p · {activeSummaryHeader.notAtLocAllowed}a · {activeSummaryHeader.notAtLocDenied}d
                </p>
              </div>
              <div className="rounded-lg border border-admin-border bg-admin-bg-subtle p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-admin-text-muted">Total Hours</p>
                <p className="text-xl font-bold text-admin-accent-text tabular-nums mt-0.5">
                  {activeSummaryHeader.totalHours.toFixed(1)}h
                </p>
                <p className="text-[11px] text-admin-text-muted">No out: {activeSummaryHeader.missingOutCount}</p>
              </div>
              <div className="rounded-lg border border-admin-border bg-admin-bg-subtle p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-admin-text-muted">Avg Hrs/Day</p>
                <p className="text-xl font-bold text-admin-text-primary tabular-nums mt-0.5">
                  {activeSummaryHeader.avgHours.toFixed(2)}h
                </p>
              </div>
            </div>
          </Card>

          {/* Monthly Table (Either All Staff Rollup OR Selected Staff Full Calendar) */}
          {monthlyError && !monthlyLoading ? (
            <ErrorState
              title="Unable to load monthly attendance"
              message={monthlyError}
              onRetry={() => {
                setMonthlyError(null);
                setMonthlyLoading(true);
                void fetchMonthly();
              }}
            />
          ) : selectedStaffId === "all" ? (
            <DataTable
              data={filteredStaffSummaries}
              columns={staffSummaryColumns}
              keyExtractor={(item) => item.staff.id}
              isLoading={monthlyLoading}
              skeletonRows={6}
              skeletonCols={6}
              emptyState={
                <EmptyState
                  heading="No staff records found"
                  subtext="Adjust the staff search query or choose another month."
                  asCard={false}
                />
              }
              renderMobileCard={(row) => (
                <div className="space-y-2.5 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => setDrawerStaff({ id: row.staff.id, name: row.staff.name, role: row.staff.role })}
                        className="font-semibold text-sm text-admin-accent hover:underline text-left truncate block max-w-full"
                      >
                        {row.staff.name}
                      </button>
                      <p className="text-xs text-admin-text-muted capitalize">
                        {row.staff.role} · {row.workingDays} work days · {row.attendancePercentage.toFixed(0)}%
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSelectedStaffId(row.staff.id);
                        setMonthlyDayFilter("all");
                      }}
                    >
                      View Days
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    <Badge variant="success">P: {row.present}</Badge>
                    <Badge variant="danger">A: {row.absent}</Badge>
                    <Badge variant="warning">H: {row.halfDays}</Badge>
                    <Badge variant="accent">L: {row.leaveDays}</Badge>
                    <Badge variant="neutral">{row.totalHours.toFixed(1)}h</Badge>
                    {row.notAtLocationCount > 0 && (
                      <Badge variant="danger">{row.notAtLocationCount} out-of-loc</Badge>
                    )}
                  </div>
                </div>
              )}
            />
          ) : (
            <DataTable
              data={filteredStaffDays}
              columns={monthlyCalendarColumns}
              keyExtractor={(day) => day.key}
              isLoading={monthlyLoading}
              skeletonRows={10}
              skeletonCols={6}
              emptyState={
                <EmptyState
                  heading="No matching calendar days"
                  subtext="Change the day filter to inspect all days of this month."
                  asCard={false}
                />
              }
              renderMobileCard={(day) => (
                <div className="space-y-2.5 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-admin-text-primary">
                        {day.dateLabel} ({day.weekday})
                      </p>
                      <p className="text-xs text-admin-text-muted">
                        {day.holidayName ? day.holidayName : day.dayType === "weekend" ? "Weekly Off" : "Working Day"}
                      </p>
                    </div>
                    <Badge variant={getDailyStatusBadgeVariant(day.status)}>
                      {day.status === "Halfday" ? "Half Day" : day.status}
                    </Badge>
                  </div>

                  {(day.checkInTime || day.locationResult !== "none") && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-admin-text-secondary">
                      <span className="font-mono">
                        IN {day.checkInTimeIST} · OUT {day.checkOutTimeIST}
                        {day.hoursWorked !== null ? ` (${day.hoursWorked.toFixed(2)}h)` : ""}
                      </span>
                      {day.locationResult !== "none" && (
                        <Badge variant={day.locationResult === "at_location" ? "success" : "danger"}>
                          {day.locationResult === "at_location" ? "At Location" : "Not at Location"}
                        </Badge>
                      )}
                    </div>
                  )}

                  {(day.checkInThumbUrl || day.checkOutThumbUrl || day.recordId) && (
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-admin-border/60">
                      <div className="flex gap-1.5">
                        <SelfieThumbnail
                          thumbUrl={day.checkInThumbUrl}
                          fullUrl={day.checkInFullUrl}
                          alt={`${day.staffName} Check In (${day.dateLabel})`}
                          onPreview={handlePreviewImage}
                        />
                        <SelfieThumbnail
                          thumbUrl={day.checkOutThumbUrl}
                          fullUrl={day.checkOutFullUrl}
                          alt={`${day.staffName} Check Out (${day.dateLabel})`}
                          onPreview={handlePreviewImage}
                        />
                      </div>
                      {day.recordId && (day.locationResult === "not_at_location" || day.adminDecision)
                        ? renderReviewControls(day.recordId, day.adminDecision)
                        : null}
                    </div>
                  )}
                </div>
              )}
            />
          )}
        </div>
      ) : (
        <div className="space-y-5 min-w-0">
          <SearchFilterBar
            searchQuery={searchQuery}
            onSearchChange={(val) => {
              setLogsLoading(true);
              setSearchQuery(val);
              setCurrentPage(1);
            }}
            searchPlaceholder="Search by staff name..."
            showClearButton={Boolean(searchQuery || statusFilter !== "All" || reviewFilter !== "All" || dateFrom || dateTo)}
            onClearFilters={() => {
              setLogsLoading(true);
              setSearchQuery("");
              setStatusFilter("All");
              setReviewFilter("All");
              setDateFrom("");
              setDateTo("");
              setCurrentPage(1);
            }}
          >
            <div className={FILTER_FIELD_CLASSES.select}>
              <Select
                value={statusFilter}
                onChange={(e) => {
                  setLogsLoading(true);
                  setStatusFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="h-11 sm:h-10 w-full text-sm"
                aria-label="Filter by Status"
              >
                <option value="All">All Statuses</option>
                <option value="Present">Present</option>
                <option value="Halfday">Half Day</option>
                <option value="Leave">Leave</option>
                <option value="Absent">Absent</option>
              </Select>
            </div>
            <div className={FILTER_FIELD_CLASSES.select}>
              <Select
                value={reviewFilter}
                onChange={(e) => {
                  setLogsLoading(true);
                  setReviewFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="h-11 sm:h-10 w-full text-sm"
                aria-label="Filter by Review Status"
              >
                <option value="All">All Review States</option>
                <option value="Pending">Pending Review</option>
                <option value="Approved">Approved</option>
                <option value="Rejected">Rejected</option>
              </Select>
            </div>
            <div className={FILTER_FIELD_CLASSES.datePair}>
              <Input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setLogsLoading(true);
                  setDateFrom(e.target.value);
                  setCurrentPage(1);
                }}
                className={`h-11 sm:h-10 text-sm ${FILTER_FIELD_CLASSES.date}`}
                aria-label="Attendance From Date"
              />
              <span className="text-xs text-admin-text-muted sm:px-0.5">to</span>
              <Input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setLogsLoading(true);
                  setDateTo(e.target.value);
                  setCurrentPage(1);
                }}
                className={`h-11 sm:h-10 text-sm ${FILTER_FIELD_CLASSES.date}`}
                aria-label="Attendance To Date"
              />
            </div>
          </SearchFilterBar>

          <DataTable
            data={records}
            columns={logsColumns}
            keyExtractor={(record) => record.id}
            isLoading={logsLoading}
            skeletonRows={6}
            skeletonCols={5}
            emptyState={
              <EmptyState
                heading="No attendance records found"
                subtext="Try adjusting your filters or search query."
                asCard={false}
              />
            }
            renderMobileCard={(record) => (
              <div className="space-y-2.5 min-w-0">
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() =>
                        setDrawerStaff({
                          id: record.users.id,
                          name: record.users.name,
                          role: record.users.role,
                        })
                      }
                      className="font-semibold text-sm text-admin-accent hover:underline text-left truncate block max-w-full"
                    >
                      {record.users.name}
                    </button>
                    <p className="text-xs text-admin-text-muted capitalize">
                      {record.users.role} · {formatDate(record.date)}
                    </p>
                  </div>
                  <Badge
                    variant={
                      record.status === "Present"
                        ? "success"
                        : record.status === "Halfday"
                          ? "warning"
                          : record.status === "Leave"
                            ? "accent"
                            : "danger"
                    }
                  >
                    {record.status}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-admin-text-secondary">
                  <span className="font-mono">
                    IN {formatTime(record.check_in_time || null)} · OUT {formatTime(record.check_out_time || null)}
                  </span>
                  <Badge variant={record.at_location ? "success" : "danger"}>
                    {record.at_location ? "At Location" : "Not at Location"}
                  </Badge>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-admin-border/60">
                  <div className="flex gap-1.5">
                    <SelfieThumbnail
                      thumbUrl={record.checkInSelfieThumbUrl}
                      fullUrl={record.checkInSelfieFullUrl}
                      alt="Check In"
                      onPreview={handlePreviewImage}
                    />
                    <SelfieThumbnail
                      thumbUrl={record.checkOutSelfieThumbUrl}
                      fullUrl={record.checkOutSelfieFullUrl}
                      alt="Check Out"
                      onPreview={handlePreviewImage}
                    />
                  </div>
                  {renderReviewControls(record.id, record.review_status)}
                </div>
              </div>
            )}
            footer={
              records.length > 0 ? (
                <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={setCurrentPage} />
              ) : undefined
            }
          />
        </div>
      )}

      {/* Image Preview Modal */}
      <Modal
        isOpen={Boolean(previewImage)}
        onClose={() => setPreviewImage(null)}
        title={previewImage ? `${previewImage.label} Selfie` : "Selfie Preview"}
        size="2xl"
      >
        {previewImage && (
          <div className="bg-admin-bg-dark rounded-lg flex items-center justify-center p-2">
            <Image
              src={previewImage.url}
              alt={previewImage.label}
              width={800}
              height={600}
              className="max-w-full max-h-[70vh] object-contain w-auto h-auto rounded"
              unoptimized
            />
          </div>
        )}
      </Modal>

      {/* Staff Monthly Attendance Drawer */}
      {drawerStaff && (
        <StaffAttendanceDrawer
          key={`${drawerStaff.id}-${selectedMonth}`}
          staff={drawerStaff}
          initialMonth={selectedMonth}
          onClose={() => setDrawerStaff(null)}
          onRecordUpdated={() => {
            void fetchMonthly();
            void fetchLogs();
          }}
        />
      )}
    </div>
  );
}
