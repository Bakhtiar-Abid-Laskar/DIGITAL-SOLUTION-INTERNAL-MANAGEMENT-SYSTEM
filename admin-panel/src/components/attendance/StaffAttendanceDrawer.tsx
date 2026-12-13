"use client";

import React, { useEffect, useState, useCallback } from 'react';
import Image from 'next/image';
import { supabase } from '@/lib/supabase';
import {
  DailyAttendanceCell,
  MonthlyAttendanceReport,
  formatMonthLabel,
  getCurrentMonth,
  shiftMonthString,
} from '@repairshop/shared';
import {
  X,
  Download,
  ChevronLeft,
  ChevronRight,
  User as UserIcon,
  MapPin,
  Clock,
  AlertCircle,
} from 'lucide-react';
import { Button } from '@/components/common/Button';
import { Badge } from '@/components/common/Badge';
import { EmptyState } from '@/components/common/EmptyState';
import { useBackdropPressGuard } from '@/components/common/Modal';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/components/common/ToastProvider';
import { fetchMonthAttendanceBundle } from '@/lib/attendanceQueries';
import { downloadAttendanceWorkbook } from '@/lib/attendanceExcel';

interface StaffAttendanceDrawerProps {
  staff: { id: string; name: string; role: string } | null;
  initialMonth?: string;
  onClose: () => void;
  onRecordUpdated?: () => void;
}

const getStatusBadgeVariant = (status: DailyAttendanceCell['status']) => {
  switch (status) {
    case 'Present':
      return 'success' as const;
    case 'Halfday':
      return 'warning' as const;
    case 'Absent':
      return 'danger' as const;
    case 'Leave':
      return 'accent' as const;
    default:
      return 'neutral' as const;
  }
};

export function StaffAttendanceDrawer({
  staff,
  initialMonth,
  onClose,
  onRecordUpdated,
}: StaffAttendanceDrawerProps) {
  const { profile, sessionUser } = useAuth();
  const { showToast } = useToast();

  const [selectedMonth, setSelectedMonth] = useState<string>(() => initialMonth || getCurrentMonth());
  const [report, setReport] = useState<MonthlyAttendanceReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [previewImage, setPreviewImage] = useState<{ url: string; label: string } | null>(null);
  const { backdropHandlers: previewBackdropHandlers } = useBackdropPressGuard(() => setPreviewImage(null));

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewImage) {
          setPreviewImage(null);
        } else {
          onClose();
        }
      }
    };
    if (staff) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [staff, onClose, previewImage]);

  const loadDrawerMonth = useCallback(async () => {
    if (!staff) return;
    try {
      const bundle = await fetchMonthAttendanceBundle({
        month: selectedMonth,
        staffId: staff.id,
      });
      setReport(bundle.report);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load monthly attendance.';
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [staff, selectedMonth, showToast]);

  useEffect(() => {
    if (!staff) return;
    let cancelled = false;
    void Promise.resolve().then(async () => {
      if (cancelled) return;
      setLoading(true);
      await loadDrawerMonth();
    });
    return () => {
      cancelled = true;
    };
  }, [staff, loadDrawerMonth]);

  const handleReviewAction = async (
    recordId: string,
    newStatus: 'approved' | 'rejected' | 'pending',
  ) => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const nowIso = new Date().toISOString();
      const { error } = await supabase
        .from('attendance')
        .update({
          review_status: newStatus,
          approved_by: user?.id,
          approved_at: nowIso,
        })
        .eq('id', recordId);
      if (error) throw error;

      showToast(`Attendance review updated to ${newStatus}`, 'success');
      await loadDrawerMonth();
      onRecordUpdated?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update review status.';
      showToast(msg, 'error');
    }
  };

  const handleExportExcel = async () => {
    if (!report || !staff) return;
    setExporting(true);
    try {
      const generatedBy = profile?.name || sessionUser?.email || 'Admin';
      const filename = await downloadAttendanceWorkbook(report, {
        staffScopeLabel: staff.name,
        generatedBy,
      });
      showToast(`Exported ${filename}`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to export Excel workbook.';
      showToast(msg, 'error');
    } finally {
      setExporting(false);
    }
  };

  if (!staff) return null;

  const staffSummary = report?.staffSummaries[0] || null;
  const days = staffSummary?.days || [];
  const currentISTMonth = getCurrentMonth();
  const isCurrentOrFutureMonth = selectedMonth >= currentISTMonth;
  const monthLabel = formatMonthLabel(selectedMonth);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-admin-bg-dark/60 backdrop-blur-xs transition-opacity animate-fade-in"
        onClick={onClose}
      />

      <div className="relative w-full max-w-2xl h-full bg-admin-bg-surface shadow-2xl flex flex-col border-l border-admin-border animate-slide-in-right z-10">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-admin-border bg-admin-bg-subtle/50">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 bg-admin-accent/10 rounded-full flex items-center justify-center border border-admin-accent/20 text-admin-accent shrink-0">
              <UserIcon size={20} />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-admin-text-primary leading-tight truncate">{staff.name}</h2>
              <p className="text-xs text-admin-text-muted uppercase tracking-wider font-semibold mt-0.5">
                {staff.role} · IST Full Month Calendar
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-admin-text-muted hover:text-admin-text-primary hover:bg-admin-bg-hover rounded-lg transition-colors cursor-pointer"
            aria-label="Close drawer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Month Navigation + Summary KPIs */}
        <div className="p-5 border-b border-admin-border bg-admin-bg-surface space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center bg-admin-bg-subtle p-1 rounded-lg border border-admin-border shadow-2xs">
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setSelectedMonth((prev) => shiftMonthString(prev, -1));
                }}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center hover:bg-admin-bg-hover text-admin-text-secondary hover:text-admin-text-primary rounded-md transition-colors cursor-pointer"
                title="Previous month"
                aria-label="Previous month"
              >
                <ChevronLeft size={18} />
              </button>
              <span className="font-semibold text-sm text-admin-text-primary w-36 text-center select-none">
                {monthLabel}
              </span>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setSelectedMonth((prev) => shiftMonthString(prev, 1));
                }}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center hover:bg-admin-bg-hover text-admin-text-secondary hover:text-admin-text-primary rounded-md transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                disabled={isCurrentOrFutureMonth}
                title="Next month"
                aria-label="Next month"
              >
                <ChevronRight size={18} />
              </button>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={handleExportExcel}
              isLoading={exporting}
              disabled={!report || loading}
              leftIcon={<Download size={14} />}
            >
              Export Excel (.xlsx)
            </Button>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            <div className="bg-admin-bg-subtle border border-admin-border p-2.5 rounded-lg text-center">
              <span className="block text-lg font-bold text-admin-text-primary tabular-nums">
                {staffSummary?.workingDays ?? 0}
              </span>
              <span className="text-[11px] font-semibold text-admin-text-muted uppercase">Work Days</span>
            </div>
            <div className="bg-admin-completed-bg border border-admin-success-border p-2.5 rounded-lg text-center">
              <span className="block text-lg font-bold text-admin-completed-fg tabular-nums">
                {staffSummary?.present ?? 0}
              </span>
              <span className="text-[11px] font-semibold text-admin-completed-fg uppercase">Present</span>
            </div>
            <div className="bg-admin-urgent-bg border border-admin-danger-border p-2.5 rounded-lg text-center">
              <span className="block text-lg font-bold text-admin-urgent-fg tabular-nums">
                {staffSummary?.absent ?? 0}
              </span>
              <span className="text-[11px] font-semibold text-admin-urgent-fg uppercase">Absent</span>
            </div>
            <div className="bg-admin-pending-bg border border-admin-warning-border p-2.5 rounded-lg text-center">
              <span className="block text-lg font-bold text-admin-pending-fg tabular-nums">
                {(staffSummary?.halfDays ?? 0)} / {(staffSummary?.leaveDays ?? 0)}
              </span>
              <span className="text-[11px] font-semibold text-admin-pending-fg uppercase">Half / Leave</span>
            </div>
            <div className="bg-admin-bg-subtle border border-admin-border p-2.5 rounded-lg text-center">
              <span className="block text-lg font-bold text-admin-text-primary tabular-nums">
                {staffSummary?.lateCount ?? 0}
              </span>
              <span className="text-[11px] font-semibold text-admin-text-muted uppercase">Late</span>
            </div>
            <div className="bg-admin-bg-subtle border border-admin-border p-2.5 rounded-lg text-center">
              <span className="block text-lg font-bold text-admin-accent-text tabular-nums">
                {(staffSummary?.totalHours ?? 0).toFixed(1)}h
              </span>
              <span className="text-[11px] font-semibold text-admin-text-muted uppercase">
                {(staffSummary?.averageHoursPerDay ?? 0).toFixed(1)}h/day
              </span>
            </div>
          </div>
        </div>

        {/* Full-Month Calendar Rows */}
        <div className="flex-1 overflow-y-auto p-5 bg-admin-bg-base/40 space-y-2.5 custom-scrollbar">
          {loading ? (
            <div className="space-y-2.5">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="p-4 bg-admin-bg-surface border border-admin-border rounded-xl flex items-center justify-between">
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 bg-admin-bg-subtle rounded-lg skeleton-pulse" />
                    <div className="space-y-2">
                      <div className="h-4 w-28 bg-admin-bg-subtle rounded skeleton-pulse" />
                      <div className="h-3 w-40 bg-admin-bg-subtle rounded skeleton-pulse" />
                    </div>
                  </div>
                  <div className="h-6 w-20 bg-admin-bg-subtle rounded-full skeleton-pulse" />
                </div>
              ))}
            </div>
          ) : days.length === 0 ? (
            <EmptyState heading="No calendar data" subtext={`Unable to build calendar for ${monthLabel}.`} asCard={false} />
          ) : (
            days.map((day) => {
              const isOffDay = day.dayType !== 'working';
              const needsReview =
                Boolean(day.recordId) &&
                day.locationResult === 'not_at_location' &&
                day.adminDecision === 'pending';

              return (
                <div
                  key={day.key}
                  className={`p-3.5 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    needsReview
                      ? 'border-admin-warning-border bg-admin-pending-bg/40'
                      : isOffDay && !day.recordId
                        ? 'border-admin-border bg-admin-bg-subtle/60'
                        : 'border-admin-border bg-admin-bg-surface'
                  }`}
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <div className="flex flex-col items-center justify-center w-12 h-12 bg-admin-bg-subtle border border-admin-border rounded-lg shrink-0">
                      <span className="text-[10px] font-bold text-admin-text-muted uppercase tracking-wider">
                        {day.weekday}
                      </span>
                      <span className="text-base font-extrabold text-admin-text-primary leading-tight">
                        {day.dayNumber}
                      </span>
                    </div>

                    <div className="flex flex-col gap-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge variant={getStatusBadgeVariant(day.status)}>
                          {day.status === 'Halfday' ? 'Half Day' : day.status === 'NotEmployed' ? 'N/A' : day.status}
                        </Badge>
                        {day.holidayName && (
                          <span className="text-xs font-medium text-admin-text-secondary truncate">
                            {day.holidayName}
                          </span>
                        )}
                        {day.lateMinutes > 0 && (
                          <Badge variant="warning">Late {day.lateMinutes}m</Badge>
                        )}
                        {day.earlyOutMinutes > 0 && (
                          <Badge variant="warning">Early {day.earlyOutMinutes}m</Badge>
                        )}
                        {day.missingCheckOut && (
                          <Badge variant="danger">
                            <AlertCircle size={11} className="mr-1" /> Missing Out
                          </Badge>
                        )}
                      </div>

                      {(day.checkInTime || day.locationResult !== 'none') && (
                        <div className="text-xs text-admin-text-secondary flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span className="font-mono">
                            {day.checkInTimeIST} → {day.checkOutTimeIST}
                          </span>
                          {day.hoursWorked !== null && (
                            <span className="font-semibold text-admin-text-primary">
                              ({day.hoursWorked.toFixed(2)}h)
                            </span>
                          )}
                          {day.locationResult === 'at_location' && (
                            <Badge variant="success">At Location</Badge>
                          )}
                          {day.locationResult === 'not_at_location' && (
                            <Badge variant="danger">Not at Location</Badge>
                          )}
                          {day.gpsLat !== null && day.gpsLng !== null && (
                            <a
                              href={`https://www.google.com/maps?q=${day.gpsLat},${day.gpsLng}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-admin-accent-text hover:underline inline-flex items-center gap-1 font-medium"
                            >
                              <MapPin size={11} /> Map
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Selfies & Review Actions */}
                  <div className="flex items-center justify-end gap-2 shrink-0">
                    {(day.checkInThumbUrl || day.checkOutThumbUrl) && (
                      <div className="flex items-center gap-1.5">
                        {day.checkInThumbUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewImage({
                                url: day.checkInFullUrl || day.checkInThumbUrl!,
                                label: `${staff.name} Check-In (${day.dateLabel})`,
                              })
                            }
                            className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-md overflow-hidden border border-admin-border-control hover:opacity-85 transition-opacity cursor-pointer"
                            title="View Check-In Selfie"
                            aria-label="View Check-In Selfie"
                          >
                            <Image
                              src={day.checkInThumbUrl}
                              alt="Check In"
                              width={44}
                              height={44}
                              className="w-full h-full object-cover"
                              unoptimized
                            />
                          </button>
                        )}
                        {day.checkOutThumbUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewImage({
                                url: day.checkOutFullUrl || day.checkOutThumbUrl!,
                                label: `${staff.name} Check-Out (${day.dateLabel})`,
                              })
                            }
                            className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-md overflow-hidden border border-admin-border-control hover:opacity-85 transition-opacity cursor-pointer"
                            title="View Check-Out Selfie"
                            aria-label="View Check-Out Selfie"
                          >
                            <Image
                              src={day.checkOutThumbUrl}
                              alt="Check Out"
                              width={44}
                              height={44}
                              className="w-full h-full object-cover"
                              unoptimized
                            />
                          </button>
                        )}
                      </div>
                    )}

                    {day.recordId && (day.locationResult === 'not_at_location' || day.adminDecision) && (
                      day.adminDecision === 'pending' ? (
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="primary"
                            className="text-xs px-2.5"
                            onClick={() => handleReviewAction(day.recordId!, 'approved')}
                          >
                            Allow
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            className="text-xs px-2.5"
                            onClick={() => handleReviewAction(day.recordId!, 'rejected')}
                          >
                            Deny
                          </Button>
                        </div>
                      ) : day.adminDecision ? (
                        <div className="flex flex-col items-end gap-1">
                          <Badge variant={day.adminDecision === 'approved' ? 'success' : 'danger'}>
                            {day.adminDecision === 'approved' ? 'Allowed' : 'Denied'}
                          </Badge>
                          <button
                            type="button"
                            onClick={() => handleReviewAction(day.recordId!, 'pending')}
                            className="text-xs text-admin-text-muted hover:text-admin-text-primary underline flex items-center gap-1 cursor-pointer"
                          >
                            <Clock size={10} /> Re-review
                          </button>
                        </div>
                      ) : null
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Selfie Preview Modal */}
      {previewImage && (
        <div
          className="fixed inset-0 z-[9999] bg-black/80 flex items-center justify-center p-4 animate-fade-in"
          {...previewBackdropHandlers}
        >
          <div
            className="relative max-w-lg w-full bg-admin-bg-surface rounded-xl overflow-hidden shadow-2xl border border-admin-border animate-scale-in"
          >
            <div className="flex items-center justify-between px-5 py-3 border-b border-admin-border bg-admin-bg-subtle/50">
              <p className="font-bold text-sm text-admin-text-primary truncate">{previewImage.label}</p>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-md hover:bg-admin-bg-hover transition-colors text-admin-text-muted hover:text-admin-text-primary cursor-pointer"
                aria-label="Close preview"
              >
                <X size={18} />
              </button>
            </div>
            <div className="bg-black/90 flex items-center justify-center p-2">
              <Image
                src={previewImage.url}
                alt={previewImage.label}
                width={700}
                height={500}
                className="max-w-full max-h-[70vh] object-contain rounded w-auto h-auto"
                unoptimized
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
