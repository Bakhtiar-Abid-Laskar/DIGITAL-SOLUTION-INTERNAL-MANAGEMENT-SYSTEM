"use client";

import { useEffect, useState, useCallback } from "react";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/lib/supabase";
import { PageHeader } from "@/components/common/PageHeader";
import { DataTable, DataTableColumn } from "@/components/common/DataTable";
import { useToast } from "@/components/common/ToastProvider";
import { Badge } from "@/components/common/Badge";
import { EmptyState } from "@/components/common/EmptyState";
import { CalendarX, Check, X, Lock } from "lucide-react";
import { ConfirmationModal } from "@/components/common/ConfirmationModal";
import { formatDate } from "@/utils/formatDate";

export default function LeavesPage() {
  const { role, isLoading: authLoading } = useAuth();
  const [leaves, setLeaves] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();

  const fetchLeaves = useCallback(async () => {
    if (role !== 'admin') return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('employee_leave')
        .select(`
          *,
          user:users!user_id(name)
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setLeaves(data || []);
    } catch (err: any) {
      console.error(err);
      showToast('Failed to fetch leaves data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [role, showToast]);

  useEffect(() => {
    if (role === 'admin') {
      fetchLeaves();
    }
  }, [role, fetchLeaves]);


  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    isDestructive: boolean;
    onConfirm: () => void;
  } | null>(null);

  const handleUpdateStatus = (id: string, status: 'approved' | 'rejected') => {
    setConfirmModal({
      isOpen: true,
      title: `${status === 'approved' ? 'Approve' : 'Reject'} Leave`,
      message: `Are you sure you want to ${status} this leave request?`,
      isDestructive: status === 'rejected',
      onConfirm: async () => {
        try {
          const { error } = await supabase.from('employee_leave').update({ 
            status,
            approved_at: new Date().toISOString()
          }).eq('id', id);
          if (error) throw error;
          
          showToast(`Leave ${status} successfully.`, 'success');
          fetchLeaves();
        } catch (err: any) {
          showToast(err.message || 'Failed to update status', 'error');
        } finally {
          setConfirmModal(null);
        }
      }
    });
  };

  if (authLoading) return <DataTable isLoading={true} skeletonRows={5} skeletonCols={5}>{null}</DataTable>;

  if (role !== 'admin') {
    return (
      <div className="h-full flex items-center justify-center">
        <EmptyState 
          icon={<Lock className="w-12 h-12 text-admin-urgent-fg" />}
          heading="Access Denied"
          subtext="Leave request management is restricted to administrators only."
        />
      </div>
    );
  }

  interface LeaveRecord {
    id: string;
    leave_date: string;
    reason?: string | null;
    status: 'pending' | 'approved' | 'rejected';
    user?: { name?: string | null } | null;
  }

  const leaveColumns: DataTableColumn<LeaveRecord>[] = [
    {
      key: 'employee',
      header: 'Employee',
      width: 'w-[22%]',
      cell: (leave) => (
        <span className="font-semibold text-admin-text-primary block truncate">
          {leave.user?.name || 'Unknown'}
        </span>
      ),
    },
    {
      key: 'leave_date',
      header: 'Leave Date',
      width: 'w-[16%]',
      cell: (leave) => (
        <span className="text-admin-text-secondary text-xs block truncate">
          {formatDate(leave.leave_date)}
        </span>
      ),
    },
    {
      key: 'reason',
      header: 'Reason',
      width: 'w-[34%]',
      cell: (leave) => (
        <span className="text-admin-text-secondary block truncate" title={leave.reason || undefined}>
          {leave.reason || '-'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      width: 'w-[14%]',
      cell: (leave) => (
        <>
          {leave.status === 'pending' && <Badge variant="warning">Pending</Badge>}
          {leave.status === 'approved' && <Badge variant="success">Approved</Badge>}
          {leave.status === 'rejected' && <Badge variant="danger">Rejected</Badge>}
        </>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      width: 'w-[14%]',
      align: 'right',
      cell: (leave) =>
        leave.status === 'pending' ? (
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => handleUpdateStatus(leave.id, 'approved')}
              className="min-h-[44px] min-w-[44px] sm:h-9 sm:w-9 sm:min-h-[36px] sm:min-w-[36px] text-admin-completed-text bg-admin-completed-bg hover:opacity-85 rounded-md transition-colors inline-flex items-center justify-center cursor-pointer border border-admin-completed-border"
              title="Approve Leave"
              aria-label="Approve Leave"
            >
              <Check size={15} />
            </button>
            <button
              type="button"
              onClick={() => handleUpdateStatus(leave.id, 'rejected')}
              className="min-h-[44px] min-w-[44px] sm:h-9 sm:w-9 sm:min-h-[36px] sm:min-w-[36px] text-admin-urgent-fg bg-admin-urgent-bg hover:opacity-85 rounded-md transition-colors inline-flex items-center justify-center cursor-pointer border border-admin-urgent-border"
              title="Reject Leave"
              aria-label="Reject Leave"
            >
              <X size={15} />
            </button>
          </div>
        ) : null,
    },
  ];

  return (
    <div className="space-y-5 w-full max-w-full min-w-0">
      <PageHeader 
        title="Leave Requests" 
        description="Manage and approve employee leave applications."
      />

      <DataTable<LeaveRecord>
        data={leaves as LeaveRecord[]}
        columns={leaveColumns}
        keyExtractor={(leave) => leave.id}
        isLoading={loading}
        skeletonRows={5}
        skeletonCols={5}
        emptyState={
          <EmptyState
            icon={<CalendarX size={40} className="text-admin-text-muted" />}
            heading="No leave requests"
            subtext="There are currently no leave requests to manage."
            asCard={false}
          />
        }
        renderMobileCard={(leave) => (
          <div className="space-y-2 min-w-0">
            <div className="flex items-start justify-between gap-2 min-w-0">
              <div className="min-w-0">
                <p className="font-semibold text-sm text-admin-text-primary truncate">{leave.user?.name || 'Unknown'}</p>
                <p className="text-xs text-admin-text-muted">{formatDate(leave.leave_date)}</p>
              </div>
              {leave.status === 'pending' && <Badge variant="warning">Pending</Badge>}
              {leave.status === 'approved' && <Badge variant="success">Approved</Badge>}
              {leave.status === 'rejected' && <Badge variant="danger">Rejected</Badge>}
            </div>
            <p className="text-xs text-admin-text-secondary break-words">{leave.reason || '-'}</p>
            {leave.status === 'pending' && (
              <div className="flex justify-end gap-2 pt-2 border-t border-admin-border">
                <button type="button" onClick={() => handleUpdateStatus(leave.id, 'approved')} className="min-h-[44px] min-w-[44px] text-admin-completed-text bg-admin-completed-bg rounded-md inline-flex items-center justify-center border border-admin-completed-border cursor-pointer" aria-label="Approve Leave"><Check size={16} /></button>
                <button type="button" onClick={() => handleUpdateStatus(leave.id, 'rejected')} className="min-h-[44px] min-w-[44px] text-admin-urgent-fg bg-admin-urgent-bg rounded-md inline-flex items-center justify-center border border-admin-urgent-border cursor-pointer" aria-label="Reject Leave"><X size={16} /></button>
              </div>
            )}
          </div>
        )}
      />

      {confirmModal?.isOpen && (
        <ConfirmationModal
          title={confirmModal.title}
          message={confirmModal.message}
          isDestructive={confirmModal.isDestructive}
          onConfirm={confirmModal.onConfirm}
          onCancel={() => setConfirmModal(null)}
        />
      )}
    </div>
  );
}
