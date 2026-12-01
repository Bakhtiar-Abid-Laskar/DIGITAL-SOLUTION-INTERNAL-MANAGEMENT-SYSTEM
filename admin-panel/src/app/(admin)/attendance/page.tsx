"use client";

import { useEffect, useState, useCallback } from "react";
import Image from "next/image";
import { supabase } from "@/lib/supabase";
import { Attendance, getSignedUrlCached, useDebounceValue } from '@repairshop/shared';
import { CalendarDays, MapPin, Clock, Image as ImageIcon, Download, X } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { SearchFilterBar } from "@/components/common/SearchFilterBar";
import { Card } from "@/components/common/Card";
import { Select } from "@/components/common/Select";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/ToastProvider";
import { DataTable, DataTableColumn } from "@/components/common/DataTable";
import { EmptyState } from "@/components/common/EmptyState";
import { Pagination } from "@/components/common/Pagination";
import dynamic from "next/dynamic";
const StaffAttendanceDrawer = dynamic(
  () => import("@/components/attendance/StaffAttendanceDrawer").then((mod) => mod.StaffAttendanceDrawer),
  { ssr: false }
);
import { exportAttendanceToCSV } from "@/utils/csv";
import { formatDate } from "@/utils/formatDate";

/** Extract Google Drive file ID from any Drive URL or bare ID */
function extractDriveFileId(urlOrId: string | null | undefined): string | null {
  if (!urlOrId) return null;
  const byPath = urlOrId.match(/\/d\/([a-zA-Z0-9_-]{20,})/);
  if (byPath) return byPath[1];
  const byParam = urlOrId.match(/[?&]id=([a-zA-Z0-9_-]{20,})/);
  if (byParam) return byParam[1];
  if (/^[a-zA-Z0-9_-]{20,}$/.test(urlOrId)) return urlOrId;
  return null;
}

type AttendanceRecord = Attendance & {
  users: { name: string; role: string; id: string };
  checkInSelfieSignedUrl?: string | null;
  checkOutSelfieSignedUrl?: string | null;
  check_in_drive_file_id?: string | null;
  check_out_drive_file_id?: string | null;
  checkin_photo_drive_link?: string | null;
  checkout_photo_drive_link?: string | null;
  at_location?: boolean;
  low_accuracy?: boolean;
  review_status?: string;
};

export default function AttendancePage() {
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  
  const [statusFilter, setStatusFilter] = useState("All");
  const [reviewFilter, setReviewFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearchQuery = useDebounceValue(searchQuery, 300);

  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const PAGE_SIZE = 15;

  const { showToast } = useToast();

  const [previewImage, setPreviewImage] = useState<{ url: string; label: string } | null>(null);
  const [selectedStaff, setSelectedStaff] = useState<{ id: string; name: string; role: string } | null>(null);
  const [exporting, setExporting] = useState(false);

  const fetchRecords = useCallback(async (cancelled = false) => {
    if (!cancelled) setLoading(true);
    try {
      let query = supabase
        .from('attendance')
        .select(`
          *,
          users!attendance_user_id_fkey(name, role, id)
        `, { count: 'exact' })
        .order('date', { ascending: false })
        .order('check_in_time', { ascending: false });

      if (statusFilter !== "All") query = query.eq('status', statusFilter);
      
      if (reviewFilter === "Pending") query = query.eq('review_status', 'pending');
      else if (reviewFilter === "Approved") query = query.eq('review_status', 'approved');
      else if (reviewFilter === "Rejected") query = query.eq('review_status', 'rejected');

      if (debouncedSearchQuery) {
        const { data: matchedUsers } = await supabase
          .from('users')
          .select('id')
          .ilike('name', `%${debouncedSearchQuery}%`);
        
        const ids = matchedUsers?.map(u => u.id) || [];
        if (ids.length === 0) {
          setRecords([]);
          setTotalPages(1);
          setLoading(false);
          return;
        }
        query = query.in('user_id', ids);
      }

      const from = (currentPage - 1) * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      query = query.range(from, to);

      const { data, error, count } = await query;
      if (cancelled) return;
      if (error) throw error;
      
      const recordsWithUrls = (data || []).map((record) => {
        const item = record as unknown as AttendanceRecord;
        const inId = extractDriveFileId(item.checkin_photo_drive_link) || extractDriveFileId(item.check_in_drive_file_id);
        const outId = extractDriveFileId(item.checkout_photo_drive_link) || extractDriveFileId(item.check_out_drive_file_id);
        if (inId) item.checkInSelfieSignedUrl = `https://drive.google.com/thumbnail?id=${inId}&sz=w400`;
        if (outId) item.checkOutSelfieSignedUrl = `https://drive.google.com/thumbnail?id=${outId}&sz=w400`;
        return item;
      });

      setRecords(recordsWithUrls);
      if (count !== null) setTotalPages(Math.ceil(count / PAGE_SIZE) || 1);
    } catch (err: any) {
      if (cancelled) return;
      console.error(err);
      showToast('Failed to fetch attendance data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, reviewFilter, debouncedSearchQuery, currentPage, showToast]);

  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, reviewFilter, debouncedSearchQuery]);

  useEffect(() => {
    let cancelled = false;
    fetchRecords(cancelled);
    return () => { cancelled = true; };
  }, [fetchRecords]);

  const handleReviewAction = async (id: string, newStatus: 'approved' | 'rejected' | 'pending') => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const nowIso = new Date().toISOString();
      const { error } = await supabase
        .from('attendance')
        .update({
          review_status: newStatus,
          approved_by: user?.id,
          approved_at: nowIso,
        })
        .eq('id', id);
      if (error) throw error;
      
      showToast(`Record marked as ${newStatus}`, 'success');
      setRecords(prev => prev.map(r => r.id === id ? { ...r, review_status: newStatus, approved_by: user?.id, approved_at: nowIso } : r));
    } catch (err: any) {
      showToast(`Failed to update review status: ${err.message}`, 'error');
    }
  };

  const handleExportAll = async () => {
    setExporting(true);
    try {
      let query = supabase
        .from('attendance')
        .select(`
          *,
          users!attendance_user_id_fkey(name, role, id)
        `)
        .order('date', { ascending: false });

      if (statusFilter !== "All") query = query.eq('status', statusFilter);
      if (reviewFilter === "Pending") query = query.eq('review_status', 'pending');
      else if (reviewFilter === "Approved") query = query.eq('review_status', 'approved');
      else if (reviewFilter === "Rejected") query = query.eq('review_status', 'rejected');

      if (debouncedSearchQuery) {
        const { data: matchedUsers } = await supabase
          .from('users')
          .select('id')
          .ilike('name', `%${debouncedSearchQuery}%`);
        const ids = matchedUsers?.map(u => u.id) || [];
        if (ids.length > 0) {
          query = query.in('user_id', ids);
        }
      }

      const { data, error } = await query;
      if (error) throw error;
      if (data) {
        const nowIST = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
        exportAttendanceToCSV(data as any, `repairshop_attendance_all_${nowIST}.csv`);
      }
    } catch (err: any) {
      showToast(`Failed to export data: ${err.message}`, 'error');
    } finally {
      setExporting(false);
    }
  };

  const SelfieThumbnail = ({ url, alt }: { url?: string | null, alt: string }) => {
    if (!url) {
      return (
        <div className="w-10 h-10 rounded-md bg-admin-bg-subtle flex items-center justify-center border border-admin-border text-admin-text-muted" title={`No ${alt} selfie`}>
          <ImageIcon size={16} />
        </div>
      );
    }
    return (
      <button
        onClick={() => setPreviewImage({ url, label: alt })}
        className="relative w-10 h-10 rounded-md overflow-hidden border border-admin-border hover:opacity-80 transition-opacity cursor-pointer shadow-xs group"
        title={`View ${alt} selfie`}
      >
        <Image 
          src={url} 
          alt={alt} 
          width={40} 
          height={40} 
          className="w-full h-full object-cover" 
          unoptimized
        />
        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
          <ImageIcon size={12} className="text-white" />
        </div>
      </button>
    );
  };

  const renderAttendanceActions = (record: AttendanceRecord) =>
    record.review_status === 'pending' ? (
      <div className="flex flex-wrap justify-end gap-1">
        <Button size="sm" variant="primary" className="h-7 text-xs px-2" onClick={() => handleReviewAction(record.id, 'approved')}>Allow</Button>
        <Button size="sm" variant="danger" className="h-7 text-xs px-2" onClick={() => handleReviewAction(record.id, 'rejected')}>Deny</Button>
      </div>
    ) : (
      <div className="flex flex-col items-end gap-1">
        <Badge
          variant={record.review_status === 'approved' ? 'success' : 'danger'}
          className="capitalize"
        >
          {record.review_status || 'Approved'}
        </Badge>
        <button
          type="button"
          onClick={() => handleReviewAction(record.id, 'pending')}
          className="text-xs text-admin-text-muted hover:text-admin-text-primary underline flex items-center gap-1 cursor-pointer"
        >
          <Clock size={10} /> Re-review
        </button>
      </div>
    );

  const attendanceColumns: DataTableColumn<AttendanceRecord>[] = [
    {
      key: 'staff',
      header: 'Staff',
      width: 'w-[20%]',
      cell: (record) => (
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => setSelectedStaff({ id: record.users.id, name: record.users.name, role: record.users.role })}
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
      key: 'date',
      header: 'Date & Status',
      width: 'w-[18%]',
      cell: (record) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <CalendarDays size={13} className="text-admin-text-muted shrink-0" />
            <span className="text-admin-text-primary font-medium text-xs truncate">
              {formatDate(record.date)}
            </span>
          </div>
          <Badge
            variant={record.status === 'Present' ? 'success' : record.status === 'Halfday' ? 'warning' : 'danger'}
            className="mt-1"
          >
            {record.status}
          </Badge>
        </div>
      ),
    },
    {
      key: 'times',
      header: 'In / Out',
      width: 'w-[16%]',
      cell: (record) => (
        <div className="space-y-1 text-xs">
          <div className="flex items-center gap-1.5 text-admin-text-secondary">
            <span className="w-7 font-semibold text-admin-text-muted">IN</span>
            <span className="font-mono">{record.check_in_time ? new Date(record.check_in_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '--:--'}</span>
          </div>
          <div className="flex items-center gap-1.5 text-admin-text-secondary">
            <span className="w-7 font-semibold text-admin-text-muted">OUT</span>
            <span className="font-mono">{record.check_out_time ? new Date(record.check_out_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '--:--'}</span>
          </div>
        </div>
      ),
    },
    {
      key: 'selfies',
      header: 'Selfies',
      width: 'w-[14%]',
      align: 'center',
      cell: (record) => (
        <div className="flex gap-1.5 justify-center">
          <SelfieThumbnail url={record.checkInSelfieSignedUrl} alt="Check In" />
          <SelfieThumbnail url={record.checkOutSelfieSignedUrl} alt="Check Out" />
        </div>
      ),
    },
    {
      key: 'location',
      header: 'Location',
      width: 'w-[18%]',
      hideBelow: 'lg',
      cell: (record) => (
        <div className="flex flex-col gap-1 items-start min-w-0">
          <Badge variant={record.at_location ? 'success' : 'danger'}>
            {record.at_location ? 'At Location' : 'Out of Bounds'}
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
      key: 'actions',
      header: 'Actions',
      width: 'w-[14%]',
      align: 'right',
      cell: (record) => renderAttendanceActions(record),
    },
  ];

  return (
    <div className="space-y-5 w-full max-w-full min-w-0">
      <PageHeader 
        title="Attendance Monitoring" 
        description="Verify staff daily attendance, selfie check-ins, and GPS location status."
        actions={
          <div className="flex items-center gap-3">
            <Button 
              variant="outline" 
              size="sm" 
              onClick={() => {
                const nowIST = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
                exportAttendanceToCSV(records, `repairshop_attendance_page_${nowIST}.csv`);
              }} 
              disabled={records.length === 0}
            >
              Export Page
            </Button>
            <Button variant="outline" size="sm" onClick={handleExportAll} isLoading={exporting} leftIcon={<Download size={14} />}>
              Export All
            </Button>
          </div>
        }
      />

      <SearchFilterBar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search by staff name..."
        showClearButton={Boolean(searchQuery || statusFilter !== "All" || reviewFilter !== "All")}
        onClearFilters={() => {
          setSearchQuery("");
          setStatusFilter("All");
          setReviewFilter("All");
        }}
      >
        <div className="w-full sm:w-36 min-w-0">
          <Select 
            value={statusFilter} 
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 text-sm"
            aria-label="Filter by Status"
          >
            <option value="All">All Statuses</option>
            <option value="Present">Present</option>
            <option value="Halfday">Half Day</option>
            <option value="Leave">Leave</option>
            <option value="Absent">Absent</option>
          </Select>
        </div>
        <div className="w-full sm:w-44 min-w-0">
          <Select 
            value={reviewFilter} 
            onChange={(e) => setReviewFilter(e.target.value)}
            className="h-10 text-sm"
            aria-label="Filter by Review Status"
          >
            <option value="All">All Review States</option>
            <option value="Pending">Pending Review</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
          </Select>
        </div>
      </SearchFilterBar>

      <DataTable
        data={records}
        columns={attendanceColumns}
        keyExtractor={(record) => record.id}
        isLoading={loading}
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
                  onClick={() => setSelectedStaff({ id: record.users.id, name: record.users.name, role: record.users.role })}
                  className="font-semibold text-sm text-admin-accent hover:underline text-left truncate block max-w-full"
                >
                  {record.users.name}
                </button>
                <p className="text-xs text-admin-text-muted capitalize">
                  {record.users.role} · {formatDate(record.date)}
                </p>
              </div>
              <Badge
                variant={record.status === 'Present' ? 'success' : record.status === 'Halfday' ? 'warning' : 'danger'}
              >
                {record.status}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-admin-text-secondary">
              <span className="font-mono">
                IN {record.check_in_time ? new Date(record.check_in_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '--:--'} · OUT {record.check_out_time ? new Date(record.check_out_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '--:--'}
              </span>
              <Badge variant={record.at_location ? 'success' : 'danger'}>
                {record.at_location ? 'At Location' : 'Out of Bounds'}
              </Badge>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-admin-border/60">
              <div className="flex gap-1.5">
                <SelfieThumbnail url={record.checkInSelfieSignedUrl} alt="Check In" />
                <SelfieThumbnail url={record.checkOutSelfieSignedUrl} alt="Check Out" />
              </div>
              {renderAttendanceActions(record)}
            </div>
          </div>
        )}
        footer={
          records.length > 0 ? (
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
            />
          ) : undefined
        }
      />

      {/* Image Preview Modal */}
      {previewImage && (
        <div
          className="fixed inset-0 z-[9999] bg-black/80 flex items-center justify-center p-4"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-admin-surface rounded-xl overflow-hidden shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3 border-b border-admin-border">
              <p className="font-semibold text-admin-text-primary">{previewImage.label} Selfie</p>
              <button
                onClick={() => setPreviewImage(null)}
                className="p-1 rounded-md hover:bg-admin-bg-subtle transition-colors text-admin-text-muted hover:text-admin-text-primary cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="bg-black flex items-center justify-center p-2">
              <Image
                src={previewImage.url.replace('sz=w400', 'sz=w1200')}
                alt={previewImage.label}
                width={800}
                height={600}
                className="max-w-full max-h-[75vh] object-contain w-auto h-auto"
                unoptimized
              />
            </div>
          </div>
        </div>
      )}

      {/* Staff Drawer */}
      {selectedStaff && (
        <StaffAttendanceDrawer 
          staff={selectedStaff} 
          onClose={() => setSelectedStaff(null)} 
        />
      )}
    </div>
  );
}
