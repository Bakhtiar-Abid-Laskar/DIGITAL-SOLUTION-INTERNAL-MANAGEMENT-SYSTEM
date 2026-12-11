"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/lib/supabase";
import { buildSafeOrIlikeClause, User, useDebounceValue } from '@repairshop/shared';
import { Check, Ban, CalendarDays, Users, Plus, Trash2, Lock, Pencil } from "lucide-react";

import Link from 'next/link';
import { AddStaffModal } from "@/components/staff/AddStaffModal";
import { EditStaffModal } from "@/components/staff/EditStaffModal";
import { PageHeader } from "@/components/common/PageHeader";
import { SearchFilterBar, FILTER_FIELD_CLASSES } from "@/components/common/SearchFilterBar";
import { Card } from "@/components/common/Card";
import { useToast } from "@/components/common/ToastProvider";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { Select } from "@/components/common/Select";
import { DataTable } from "@/components/common/DataTable";
import { DataTableSkeleton } from "@/components/common/Skeleton";
import { EmptyState } from "@/components/common/EmptyState";
import { ConfirmationModal } from "@/components/common/ConfirmationModal";
import { useAppConfig } from "@/context/AppConfigContext";
import { Pagination } from "@/components/common/Pagination";
import { formatDate } from "@/utils/formatDate";
import { parseEdgeFunctionError } from "@/lib/edgeFunctions";

export default function StaffPage() {
  const { role, isLoading: authLoading } = useAuth();
  const [staff, setStaff] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const { config } = useAppConfig();

  const [roleFilter, setRoleFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearchQuery = useDebounceValue(searchQuery, 300);

  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const requestSeqRef = useRef(0);
  const PAGE_SIZE = 20;

  const { showToast } = useToast();
  const [isAddStaffOpen, setIsAddStaffOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<User | null>(null);

  const fetchStaff = useCallback(async (cancelled = false) => {
    if (role !== 'admin') return;
    const reqId = ++requestSeqRef.current;
    if (!cancelled) setLoading(true);

    try {
      let query = supabase.from('users').select('*', { count: 'exact' }).order('created_at', { ascending: false });

      if (roleFilter !== "All") query = query.eq('role', roleFilter);
      if (statusFilter === "Active") query = query.eq('is_active', true);
      if (statusFilter === "Inactive" || statusFilter === "Pending/Blocked") query = query.eq('is_active', false);
      const searchOr = buildSafeOrIlikeClause(['name', 'email'], debouncedSearchQuery, ['phone']);
      if (searchOr) {
        query = query.or(searchOr);
      }

      const from = (currentPage - 1) * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      query = query.range(from, to);

      const { data, error, count } = await query;
      if (cancelled || reqId !== requestSeqRef.current) return;
      if (error) throw error;
      if (data) setStaff(data as User[]);
      if (count !== null) setTotalPages(Math.ceil(count / PAGE_SIZE) || 1);
    } catch (err: any) {
      if (cancelled || reqId !== requestSeqRef.current) return;
      console.error(err);
      showToast('Failed to fetch staff data.', 'error');
    } finally {
      if (!cancelled && reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [role, roleFilter, statusFilter, debouncedSearchQuery, currentPage, showToast]);

  useEffect(() => {
    setCurrentPage(1);
  }, [roleFilter, statusFilter, debouncedSearchQuery]);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      await fetchStaff(cancelled);
    };
    run();
    return () => { cancelled = true; };
  }, [fetchStaff]);

  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    isDestructive: boolean;
    onConfirm: () => void;
  } | null>(null);

  const handleApprove = (id: string, name: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Activate Staff Member',
      message: `Are you sure you want to activate ${name}? They will regain login access to the system.`,
      isDestructive: false,
      onConfirm: async () => {
        try {
          const { data: rpcData, error: rpcErr } = await supabase.rpc('admin_manage_staff_status', {
            p_user_id: id,
            p_action: 'activate',
          });

          if (rpcErr) throw new Error(rpcErr.message);
          if (rpcData?.error) throw new Error(rpcData.error);

          showToast(`${name} has been activated successfully.`, 'success');
          fetchStaff();
        } catch (err: any) {
          console.error(err);
          showToast(`Failed to activate staff: ${err.message}`, 'error');
        } finally {
          setConfirmModal(null);
        }
      }
    });
  };

  const handleDeactivate = (id: string, name: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Deactivate Staff Member',
      message: `Are you sure you want to deactivate ${name}? Their login access will be immediately revoked, and they will no longer appear in job assignment pickers. All past jobs, payments, attendance, and financial history will remain intact.`,
      isDestructive: true,
      onConfirm: async () => {
        try {
          const { data: rpcData, error: rpcErr } = await supabase.rpc('admin_manage_staff_status', {
            p_user_id: id,
            p_action: 'deactivate',
          });

          if (rpcErr) throw new Error(rpcErr.message);
          if (rpcData?.error) throw new Error(rpcData.error);

          showToast(`${name} has been deactivated and login access revoked.`, 'success');
          fetchStaff();
        } catch (err: any) {
          console.error(err);
          showToast(`Failed to deactivate staff: ${err.message}`, 'error');
        } finally {
          setConfirmModal(null);
        }
      }
    });
  };

  const handleDelete = (id: string, name: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Delete Staff Member',
      message: `Are you sure you want to delete ${name}? If this staff member has associated historical records (such as jobs, payments, or attendance), their account will be safely deactivated to preserve accounting records. If they have no records, their account will be permanently deleted.`,
      isDestructive: true,
      onConfirm: async () => {
        setConfirmModal(null);
        try {
          const { data: rpcData, error: rpcErr } = await supabase.rpc('admin_manage_staff_status', {
            p_user_id: id,
            p_action: 'delete',
          });

          if (rpcErr) {
            const { data, error } = await supabase.functions.invoke('admin-delete-user', {
              body: { userId: id, action: 'delete' }
            });
            if (error) {
              const errorMsg = await parseEdgeFunctionError(error, `Failed to process ${name}`);
              throw new Error(errorMsg);
            }
            if (data?.error) throw new Error(data.error);
            showToast(data?.message || `${name} processed successfully.`, 'success');
          } else {
            showToast(rpcData?.message || `${name} processed successfully.`, 'success');
          }
          fetchStaff();
        } catch (err: any) {
          console.error(err);
          showToast(`Action failed: ${err.message}`, 'error');
          fetchStaff();
        }
      }
    });
  };

  if (authLoading) return <DataTableSkeleton rows={6} cols={4} />;

  if (role !== 'admin') {
    return (
      <div className="h-full flex items-center justify-center">
        <EmptyState
          icon={<Lock className="w-12 h-12 text-admin-urgent-fg" />}
          heading="Access Denied"
          subtext="Staff management is restricted to administrators only."
        />
      </div>
    );
  }

  const renderStaffActions = (user: User) => (
    <div className="flex items-center justify-end gap-1.5">
      <button
        type="button"
        onClick={() => setEditingStaff(user)}
        className="min-h-[44px] min-w-[44px] sm:h-9 sm:w-9 sm:min-h-[36px] sm:min-w-[36px] text-admin-text-secondary hover:text-admin-accent-text hover:bg-admin-bg-subtle rounded-md transition-colors inline-flex items-center justify-center cursor-pointer"
        title="Edit Staff Member"
        aria-label="Edit Staff Member"
      >
        <Pencil size={15} />
      </button>
      <Link
        href={`/attendance?search=${encodeURIComponent(user.name)}`}
        className="min-h-[44px] min-w-[44px] sm:h-9 sm:w-9 sm:min-h-[36px] sm:min-w-[36px] text-admin-text-secondary hover:text-admin-accent-text hover:bg-admin-bg-subtle rounded-md transition-colors inline-flex items-center justify-center"
        title="View Attendance"
        aria-label="View Attendance"
      >
        <CalendarDays size={15} />
      </Link>
      {user.is_active ? (
        <button
          type="button"
          onClick={() => handleDeactivate(user.id, user.name)}
          className="min-h-[44px] min-w-[44px] sm:h-9 sm:w-9 sm:min-h-[36px] sm:min-w-[36px] text-admin-text-secondary hover:text-admin-urgent-fg hover:bg-admin-urgent-bg/40 rounded-md transition-colors inline-flex items-center justify-center cursor-pointer"
          title="Deactivate Staff"
          aria-label="Deactivate Staff"
        >
          <Ban size={15} />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => handleApprove(user.id, user.name)}
          className="min-h-[44px] min-w-[44px] sm:h-9 sm:w-9 sm:min-h-[36px] sm:min-w-[36px] text-admin-text-secondary hover:text-admin-completed-text hover:bg-admin-completed-bg/50 rounded-md transition-colors inline-flex items-center justify-center cursor-pointer"
          title="Activate Staff"
          aria-label="Activate Staff"
        >
          <Check size={15} />
        </button>
      )}
      <button
        type="button"
        onClick={() => handleDelete(user.id, user.name)}
        className="min-h-[44px] min-w-[44px] sm:h-9 sm:w-9 sm:min-h-[36px] sm:min-w-[36px] text-admin-text-secondary hover:text-admin-urgent-fg hover:bg-admin-urgent-bg/40 rounded-md transition-colors inline-flex items-center justify-center cursor-pointer"
        title="Delete Staff"
        aria-label="Delete Staff"
      >
        <Trash2 size={15} />
      </button>
    </div>
  );

  return (
    <div className="space-y-5 w-full max-w-full min-w-0">

      <PageHeader
        title="Staff Management"
        description="Manage your team, their roles, and approve access."
        actions={
          <div className="flex items-center gap-3">
            <Link
              href="/staff/leaves"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[34px] px-3 py-1.5 rounded-md border border-admin-border-control bg-admin-bg-surface hover:bg-admin-bg-subtle text-sm font-medium text-admin-text-primary transition-colors"
            >
              <CalendarDays size={15} />
              <span>Leave Requests</span>
            </Link>
            <Button size="sm" onClick={() => setIsAddStaffOpen(true)} leftIcon={<Plus size={15} />}>
              Add Staff
            </Button>
          </div>
        }
      />

      <SearchFilterBar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search staff by name or email..."
        showClearButton={Boolean(searchQuery || roleFilter !== 'All' || statusFilter !== 'All')}
        onClearFilters={() => {
          setSearchQuery("");
          setRoleFilter("All");
          setStatusFilter("All");
        }}
      >
        <div className={FILTER_FIELD_CLASSES.select}>
          <Select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="h-11 sm:h-10 w-full text-sm"
            aria-label="Filter by Role"
          >
            <option value="All">All Roles</option>
            {config.roles.map(r => (
              <option key={r.id} value={r.id}>{r.id.charAt(0).toUpperCase() + r.id.slice(1)}</option>
            ))}
          </Select>
        </div>

        <div className={FILTER_FIELD_CLASSES.select}>
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-11 sm:h-10 w-full text-sm"
            aria-label="Filter by Status"
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active Staff</option>
            <option value="Inactive">Inactive Staff</option>
          </Select>
        </div>
      </SearchFilterBar>

      <AddStaffModal
        isOpen={isAddStaffOpen}
        onClose={() => setIsAddStaffOpen(false)}
        onSuccess={fetchStaff}
      />

      <EditStaffModal
        isOpen={Boolean(editingStaff)}
        user={editingStaff}
        onClose={() => setEditingStaff(null)}
        onSuccess={fetchStaff}
      />

      <DataTable
        data={staff}
        isLoading={loading}
        skeletonRows={6}
        skeletonCols={5}
        keyExtractor={(u) => u.id}
        columns={[
          {
            key: 'name',
            header: 'Staff',
            width: 'w-[28%]',
            cell: (u) => (
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 shrink-0 rounded-full bg-admin-accent-dim text-admin-accent border border-admin-accent/20 flex items-center justify-center font-bold text-xs">
                  {u.name[0]?.toUpperCase() || 'U'}
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-admin-text-primary truncate" title={u.name}>
                    {u.name}
                  </div>
                  <div className="text-xs text-admin-text-muted lg:hidden truncate" title={u.email}>
                    {u.email}
                  </div>
                </div>
              </div>
            ),
          },
          {
            key: 'contact',
            header: 'Contact',
            width: 'w-[24%]',
            hideBelow: 'lg',
            cell: (u) => (
              <div className="min-w-0">
                <div className="text-admin-text-primary text-xs font-medium truncate" title={u.email}>
                  {u.email}
                </div>
                <div className="text-xs text-admin-text-muted truncate">{u.phone || 'No phone'}</div>
              </div>
            ),
          },
          {
            key: 'role',
            header: 'Role',
            width: 'w-[12%]',
            cell: (u) => (
              <span className="inline-block px-2 py-0.5 rounded-full bg-admin-bg-subtle text-admin-text-secondary border border-admin-border text-xs font-medium capitalize">
                {u.role}
              </span>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            width: 'w-[11%]',
            cell: (u) =>
              u.is_active ? <Badge variant="success">Active</Badge> : <Badge variant="warning">Inactive</Badge>,
          },
          {
            key: 'joined',
            header: 'Joined',
            width: 'w-[11%]',
            hideBelow: 'xl',
            cell: (u) => <span className="text-admin-text-muted text-xs">{formatDate(u.created_at)}</span>,
          },
          {
            key: 'actions',
            header: 'Actions',
            width: 'w-[18%]',
            align: 'right',
            cell: (u) => renderStaffActions(u),
          },
        ]}
        emptyState={
          <EmptyState
            icon={<Users size={48} />}
            heading="No staff members found"
            subtext="Try adjusting your filters or search."
            asCard={false}
          />
        }
        renderMobileCard={(u) => (
          <div className="space-y-2.5 min-w-0">
            <div className="flex items-start justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 shrink-0 rounded-full bg-admin-accent-dim text-admin-accent border border-admin-accent/20 flex items-center justify-center font-bold text-xs">
                  {u.name[0]?.toUpperCase() || 'U'}
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-admin-text-primary truncate">{u.name}</p>
                  <p className="text-xs text-admin-text-muted truncate">{u.email}</p>
                  <p className="text-xs text-admin-text-muted truncate">{u.phone || 'No phone'}</p>
                </div>
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                {u.is_active ? <Badge variant="success">Active</Badge> : <Badge variant="warning">Inactive</Badge>}
                <span className="text-[11px] capitalize text-admin-text-secondary">{u.role}</span>
              </div>
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-admin-border/60">
              <span className="text-[11px] text-admin-text-muted">Joined {formatDate(u.created_at)}</span>
              {renderStaffActions(u)}
            </div>
          </div>
        )}
        footer={
          staff.length > 0 ? (
            <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={setCurrentPage} />
          ) : undefined
        }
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
