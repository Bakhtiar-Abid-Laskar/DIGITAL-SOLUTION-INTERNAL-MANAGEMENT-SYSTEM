"use client";

import { Suspense, useEffect, useState, useCallback, useMemo, useRef } from "react";
import { supabase } from "@/lib/supabase";
import {
  Job,
  JOB_PRIORITIES,
  OPEN_JOB_STATUSES,
  User,
  buildSafeOrIlikeClause,
  canMarkJobDelivered,
  formatCurrency,
  getISTDateRangeUTC,
  POSTGREST_EXCLUDED_INVOICE_STATUS_LIST,
  useDebounceValue,
} from '@repairshop/shared';
import { ActiveFiltersBar, ActiveFilterItem } from "@/components/common/ActiveFiltersBar";
import { PageHeader } from "@/components/common/PageHeader";
import { Card } from "@/components/common/Card";
import { Button } from "@/components/common/Button";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { StatusBadge } from "@/components/common/StatusBadge";
import { PriorityBadge } from "@/components/common/PriorityBadge";
import { Tabs } from "@/components/common/Tabs";
import { Pagination } from "@/components/common/Pagination";
import { DataTable, DataTableColumn } from "@/components/common/DataTable";
import { ErrorState } from "@/components/common/ErrorState";
import { EmptyState } from "@/components/common/EmptyState";
import { ConfirmationModal } from "@/components/common/ConfirmationModal";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/components/common/ToastProvider";
import ReassignTechnicianModal from "@/components/jobs/ReassignTechnicianModal";
import { PlusCircle, Search, Download, Briefcase, X, SlidersHorizontal, ChevronDown, ChevronUp, Flame, Clock, CheckCircle2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { exportJobsToCSV } from "@/utils/csv";
import { formatDate } from "@/utils/formatDate";
import { cn } from "@/lib/utils";

function JobsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { role } = useAuth();
  const { showToast } = useToast();

  const [jobs, setJobs] = useState<Job[]>([]);
  const [technicians, setTechnicians] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Counts for tabs
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const [totalCount, setTotalCount] = useState(0);
  
  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const PAGE_SIZE = 20;

  // Filters
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get("status") || "All");
  const [techFilter, setTechFilter] = useState(() => searchParams.get("technician") || "All");
  const [priorityFilter, setPriorityFilter] = useState(() => searchParams.get("priority") || "All");
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get("search") || "");
  const debouncedSearchQuery = useDebounceValue(searchQuery, 300);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [isFilterExpanded, setIsFilterExpanded] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const requestSeqRef = useRef(0);

  // Modals/Drawers
  const [reassignJob, setReassignJob] = useState<Job | null>(null);
  const [checkingDeliverId, setCheckingDeliverId] = useState<string | null>(null);
  const [deliverSaving, setDeliverSaving] = useState(false);
  const [deliverConfirm, setDeliverConfirm] = useState<{
    job: Job;
    pendingBalance: number;
    hasInvoice: boolean;
  } | null>(null);

  const secondaryFilterCount = useMemo(() => {
    let count = 0;
    if (techFilter !== 'All') count++;
    if (priorityFilter !== 'All') count++;
    if (dateFrom) count++;
    if (dateTo) count++;
    return count;
  }, [techFilter, priorityFilter, dateFrom, dateTo]);

  const fetchTabCounts = useCallback(async () => {
    // Primary: Single round-trip RPC aggregation
    try {
      const { data, error } = await supabase.rpc('get_job_status_counts');
      if (!error && data) {
        const counts = data.counts || {};
        setStatusCounts({
          'Received': counts['Received'] || 0,
          'In Progress': counts['In Progress'] || 0,
          'Waiting for Materials': counts['Waiting for Materials'] || 0,
          'Delay for Customer Response': counts['Delay for Customer Response'] || 0,
          'Other': counts['Other'] || 0,
          'Completed': counts['Completed'] || 0,
          'Not Repairable': counts['Not Repairable'] || 0,
          'Delivered': counts['Delivered'] || 0,
          'Cancelled': counts['Cancelled'] || 0,
        });
        setTotalCount(data.total || 0);
        return;
      }
    } catch (rpcErr) {
      console.warn('RPC get_job_status_counts unavailable, using fallback:', rpcErr);
    }

    // Graceful Fallback: Parallel count queries if RPC not yet deployed
    try {
      const [allRes, recRes, progRes, waitRes, delayRes, otherRes, compRes, notRepRes, delivRes, cancelRes] = await Promise.all([
        supabase.from('jobs').select('id', { count: 'exact', head: true }),
        supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Received'),
        supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'In Progress'),
        supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Waiting for Materials'),
        supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Delay for Customer Response'),
        supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Other'),
        supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Completed'),
        supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Not Repairable'),
        supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Delivered'),
        supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Cancelled'),
      ]);

      setStatusCounts({
        'Received': recRes.count || 0,
        'In Progress': progRes.count || 0,
        'Waiting for Materials': waitRes.count || 0,
        'Delay for Customer Response': delayRes.count || 0,
        'Other': otherRes.count || 0,
        'Completed': compRes.count || 0,
        'Not Repairable': notRepRes.count || 0,
        'Delivered': delivRes.count || 0,
        'Cancelled': cancelRes.count || 0,
      });
      setTotalCount(allRes.count || 0);
    } catch (err) {
      console.error('Error fetching tab counts fallback:', err);
    }
  }, []);

  const executeFilteredJobsQuery = useCallback(async (opts: { from?: number; to?: number; limit?: number }) => {
    const dateRange = getISTDateRangeUTC(dateFrom, dateTo);
    if (!dateRange.isValid) {
      throw new Error(dateRange.error || 'Invalid date range.');
    }

    let query = supabase.from('jobs').select(`
      *,
      technician:users!jobs_technician_id_fkey(name),
      job_technicians(technician_id, removed_at, technician:users!job_technicians_technician_id_fkey(name))
    `, { count: 'exact' }).order('created_at', { ascending: false }).order('id', { ascending: false });

    if (statusFilter === "active") {
      query = query.in('status', [...OPEN_JOB_STATUSES]);
    } else if (statusFilter !== "All") {
      query = query.eq('status', statusFilter);
    }

    if (techFilter !== "All") {
      const { data: assignedRows, error: assignErr } = await supabase
        .from('job_technicians')
        .select('job_id')
        .eq('technician_id', techFilter)
        .is('removed_at', null);
      if (assignErr) throw assignErr;

      const assignedIds = Array.from(
        new Set((assignedRows || []).map((r: { job_id: string }) => r.job_id).filter(Boolean))
      );
      if (assignedIds.length > 0) {
        query = query.or(`technician_id.eq.${techFilter},id.in.(${assignedIds.join(',')})`);
      } else {
        query = query.eq('technician_id', techFilter);
      }
    }

    if (priorityFilter !== "All") query = query.eq('priority', priorityFilter);
    if (dateRange.startUtcIso) query = query.gte('created_at', dateRange.startUtcIso);
    if (dateRange.endUtcIso) query = query.lte('created_at', dateRange.endUtcIso);

    const searchOrClause = buildSafeOrIlikeClause(
      ['job_code', 'customer_name', 'customer_address', 'serial_number', 'reported_issue', 'remarks', 'work_notes'],
      debouncedSearchQuery,
      ['customer_contact']
    );
    if (searchOrClause) {
      query = query.or(searchOrClause);
    }

    if (typeof opts.from === 'number' && typeof opts.to === 'number') {
      query = query.range(opts.from, opts.to);
    } else if (typeof opts.limit === 'number') {
      query = query.limit(opts.limit);
    }

    const { data, error: queryError, count } = await query;
    if (queryError) throw queryError;
    return { data: data || [], count };
  }, [statusFilter, techFilter, priorityFilter, dateFrom, dateTo, debouncedSearchQuery]);

  const fetchJobs = useCallback(async (cancelled = false) => {
    const reqId = ++requestSeqRef.current;
    try {
      if (!cancelled) {
        setLoading(true);
        setError(null);
      }
      const from = (currentPage - 1) * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      const { data, count } = await executeFilteredJobsQuery({ from, to });

      if (cancelled || reqId !== requestSeqRef.current) return;
      setJobs(data as any);
      if (typeof count === 'number') setTotalPages(Math.ceil(count / PAGE_SIZE) || 1);
    } catch (err: any) {
      if (cancelled || reqId !== requestSeqRef.current) return;
      console.error(err);
      setJobs([]);
      setTotalPages(1);
      setError(err.message || 'Failed to fetch jobs.');
    } finally {
      if (!cancelled && reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [executeFilteredJobsQuery, currentPage]);

  const fetchTechnicians = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('role', 'technician')
        .eq('is_active', true);
      if (error) throw error;
      if (data) setTechnicians(data as User[]);
    } catch (err) {
      console.error('Failed to fetch technicians', err);
    }
  }, []);

  useEffect(() => {
    setStatusFilter(searchParams.get("status") || "All");
    setTechFilter(searchParams.get("technician") || "All");
    setPriorityFilter(searchParams.get("priority") || "All");
    setSearchQuery(searchParams.get("search") || "");
    setCurrentPage(1);
  }, [searchParams]);

  useEffect(() => {
    fetchTechnicians();
    fetchTabCounts();
  }, [fetchTechnicians, fetchTabCounts]);

  useEffect(() => {
    let cancelled = false;
    fetchJobs(cancelled);
    
    const channel = supabase.channel('admin-joblist-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jobs' }, () => {
        fetchJobs();
        fetchTabCounts();
      })
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [fetchJobs, fetchTabCounts]);

  const handleExportCSV = async () => {
    try {
      setExportingCsv(true);
      const { data } = await executeFilteredJobsQuery({ limit: 2000 });
      exportJobsToCSV(data as Job[]);
    } catch (err: any) {
      showToast(err.message || 'Failed to export filtered jobs.', 'error');
    } finally {
      setExportingCsv(false);
    }
  };

  const openJobDetail = (job: Job) => {
    router.push(`/jobs/${job.id}`);
  };

  const openReassign = (e: React.MouseEvent, job: Job) => {
    e.stopPropagation();
    setReassignJob(job);
  };

  const handleRequestMarkDelivered = async (e: React.MouseEvent, job: Job) => {
    e.stopPropagation();
    if (!canMarkJobDelivered(role, job.status)) return;
    try {
      setCheckingDeliverId(job.id);
      const { data: invRows, error: invErr } = await supabase
        .from('invoices')
        .select('id, grand_total, amount_paid, status')
        .eq('job_id', job.id)
        .not('status', 'in', POSTGREST_EXCLUDED_INVOICE_STATUS_LIST);
      if (invErr) throw invErr;

      const rows = invRows || [];
      const pendingBalance = rows.reduce(
        (sum, inv: any) => sum + Math.max(0, Number(inv.grand_total || 0) - Number(inv.amount_paid || 0)),
        0
      );
      setDeliverConfirm({
        job,
        pendingBalance,
        hasInvoice: rows.length > 0,
      });
    } catch (err: any) {
      showToast(err.message || 'Failed to check payment status.', 'error');
    } finally {
      setCheckingDeliverId(null);
    }
  };

  const handleConfirmDeliver = async () => {
    if (!deliverConfirm) return;
    if (!canMarkJobDelivered(role, deliverConfirm.job.status)) return;
    try {
      setDeliverSaving(true);
      const { error: updateErr } = await supabase
        .from('jobs')
        .update({ status: 'Delivered' })
        .eq('id', deliverConfirm.job.id);
      if (updateErr) throw updateErr;

      showToast(`${deliverConfirm.job.job_code} marked as Delivered.`, 'success');
      setDeliverConfirm(null);
      fetchJobs();
      fetchTabCounts();
    } catch (err: any) {
      showToast(err.message || 'Failed to mark job as Delivered.', 'error');
    } finally {
      setDeliverSaving(false);
    }
  };

  const handleStatusChange = (val: string) => {
    setStatusFilter(val);
    setCurrentPage(1);
  };

  const handleTechChange = (val: string) => {
    setTechFilter(val);
    setCurrentPage(1);
  };

  const handlePriorityChange = (val: string) => {
    setPriorityFilter(val);
    setCurrentPage(1);
  };

  const handleDateFromChange = (val: string) => {
    setDateFrom(val);
    setCurrentPage(1);
  };

  const handleDateToChange = (val: string) => {
    setDateTo(val);
    setCurrentPage(1);
  };

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    setCurrentPage(1);
  };

  const handleClearFilters = () => {
    setSearchQuery('');
    setDateFrom('');
    setDateTo('');
    setTechFilter('All');
    setPriorityFilter('All');
    setStatusFilter('All');
    setCurrentPage(1);
    if (searchParams.toString()) {
      router.replace('/jobs');
    }
  };

  const activeFilters = useMemo(() => {
    const list: ActiveFilterItem[] = [];
    if (searchQuery.trim()) {
      list.push({
        id: 'search',
        label: 'Search',
        value: `"${searchQuery.trim()}"`,
        onRemove: () => handleSearchChange(''),
      });
    }
    if (techFilter !== 'All') {
      const techName = technicians.find(t => t.id === techFilter)?.name || 'Technician';
      list.push({
        id: 'technician',
        label: 'Technician',
        value: techName,
        onRemove: () => handleTechChange('All'),
      });
    }
    if (priorityFilter !== 'All') {
      list.push({
        id: 'priority',
        label: 'Priority',
        value: priorityFilter,
        onRemove: () => handlePriorityChange('All'),
      });
    }
    if (dateFrom) {
      list.push({
        id: 'dateFrom',
        label: 'From',
        value: dateFrom,
        onRemove: () => handleDateFromChange(''),
      });
    }
    if (dateTo) {
      list.push({
        id: 'dateTo',
        label: 'To',
        value: dateTo,
        onRemove: () => handleDateToChange(''),
      });
    }
    if (statusFilter !== 'All') {
      list.push({
        id: 'status',
        label: 'Status',
        value: statusFilter === 'active' ? 'Open' : statusFilter,
        onRemove: () => handleStatusChange('All'),
      });
    }
    return list;
  }, [searchQuery, techFilter, priorityFilter, dateFrom, dateTo, statusFilter, technicians]);

  const openJobsCount = OPEN_JOB_STATUSES.reduce((sum, s) => sum + (statusCounts[s] || 0), 0);
  const tabItems = [
    { id: "All", label: `All (${totalCount})` },
    { id: "active", label: `Open (${openJobsCount})` },
    { id: "Received", label: `Received (${statusCounts['Received'] || 0})` },
    { id: "In Progress", label: `In Progress (${statusCounts['In Progress'] || 0})` },
    { id: "Waiting for Materials", label: `Waiting (${statusCounts['Waiting for Materials'] || 0})` },
    { id: "Delay for Customer Response", label: `Delayed (${statusCounts['Delay for Customer Response'] || 0})` },
    { id: "Other", label: `Other (${statusCounts['Other'] || 0})` },
    { id: "Completed", label: `Completed (${statusCounts['Completed'] || 0})` },
    { id: "Not Repairable", label: `Not Repairable (${statusCounts['Not Repairable'] || 0})` },
    { id: "Delivered", label: `Delivered (${statusCounts['Delivered'] || 0})` },
    { id: "Cancelled", label: `Cancelled (${statusCounts['Cancelled'] || 0})` },
  ];

  const getTechNamesLabel = (job: Job) => {
    const techNames = [
      job.technician?.name,
      ...(job.job_technicians || [])
        .filter((jt: { removed_at?: string | null }) => !jt.removed_at)
        .map((jt: { technician?: { name?: string | null } | null }) => jt.technician?.name),
    ].filter((v): v is string => Boolean(v));
    const uniqueNames = Array.from(new Set(techNames));
    return uniqueNames.length > 0 ? uniqueNames.join(', ') : 'Unassigned';
  };

  const jobColumns: DataTableColumn<Job>[] = [
    {
      key: 'job_code',
      header: 'Job',
      width: 'w-[15%]',
      cell: (job) => (
        <div className="min-w-0">
          <div className="font-mono font-bold text-xs text-admin-text-primary truncate" title={job.job_code}>
            {job.job_code}
          </div>
          <div className="text-[11px] text-admin-text-muted truncate">
            {formatDate(job.created_at)}
          </div>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      width: 'w-[22%]',
      cell: (job) => (
        <div className="min-w-0">
          <div className="font-semibold text-admin-text-primary truncate" title={job.customer_name}>
            {job.customer_name}
          </div>
          <div className="text-xs text-admin-text-muted truncate">{job.customer_contact}</div>
        </div>
      ),
    },
    {
      key: 'device',
      header: 'Device',
      width: 'w-[15%]',
      hideBelow: 'lg',
      cell: (job) => {
        const device = job.device_type || (job as { device_type_id?: string | null }).device_type_id || '—';
        return (
          <span className="text-admin-text-secondary block truncate" title={device}>
            {device}
          </span>
        );
      },
    },
    {
      key: 'technician',
      header: 'Technician',
      width: 'w-[19%]',
      cell: (job) => {
        const techLabel = getTechNamesLabel(job);
        return (
          <div className="min-w-0 flex flex-col items-start gap-0.5">
            <span className="text-admin-text-secondary text-xs w-full truncate" title={techLabel}>
              {techLabel}
            </span>
            <button
              type="button"
              onClick={(e) => openReassign(e, job)}
              className="text-xs text-admin-accent-text hover:underline font-semibold cursor-pointer min-h-[32px] inline-flex items-center"
            >
              Reassign
            </button>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      width: 'w-[16%]',
      cell: (job) => (
        <div className="flex flex-col items-start gap-1 min-w-0">
          <StatusBadge status={job.status} />
          <div className="xl:hidden">
            <PriorityBadge priority={job.priority} />
          </div>
        </div>
      ),
    },
    {
      key: 'priority',
      header: 'Priority',
      width: 'w-[11%]',
      hideBelow: 'xl',
      cell: (job) => <PriorityBadge priority={job.priority} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      width: 'w-[14%]',
      align: 'right',
      cell: (job) => (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {canMarkJobDelivered(role, job.status) && (
            <Button
              size="sm"
              onClick={(e) => handleRequestMarkDelivered(e, job)}
              isLoading={checkingDeliverId === job.id}
              disabled={checkingDeliverId === job.id}
              leftIcon={<CheckCircle2 size={13} />}
              className="bg-admin-success hover:bg-admin-completed-text text-white border-transparent px-2.5 text-xs"
              title="Mark as Delivered"
            >
              Deliver
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="px-2.5 text-xs"
            onClick={(e) => { e.stopPropagation(); openJobDetail(job); }}
          >
            View
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5 w-full max-w-full min-w-0">
      <PageHeader 
        title="Jobs Management" 
        description="View and manage all customer repair jobs."
        actions={
          <div className="flex items-center gap-3">
            <Button size="sm" leftIcon={<PlusCircle size={15} />} onClick={() => router.push('/jobs/new')}>
              Create Job
            </Button>
            <Button size="sm" variant="outline" leftIcon={<Download size={15} />} isLoading={exportingCsv} onClick={handleExportCSV}>
              Export CSV
            </Button>
          </div>
        }
      />

      {/* Tabs */}
      <Tabs 
        items={tabItems} 
        activeId={statusFilter} 
        onChange={handleStatusChange} 
      />

      {/* Filter Bar */}
      <Card noAccentLine className="p-4 flex flex-col gap-3 bg-admin-bg-surface border border-admin-border rounded-lg shadow-xs">
        {/* Top Control Bar: Search + Presets + Filter Drawer Toggle */}
        <div className="flex flex-wrap items-center gap-3 justify-between">
          <div className="relative w-full sm:flex-1 sm:min-w-[180px] max-w-md min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-admin-text-muted pointer-events-none" size={16} />
            <Input 
              placeholder="Search code, customer, contact..." 
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              className="pl-9 pr-11 text-sm"
              aria-label="Search jobs"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => handleSearchChange('')}
                className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-admin-text-muted hover:text-admin-text-primary rounded-md hover:bg-admin-bg-hover transition-colors cursor-pointer"
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Quick Filter Presets */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-admin-text-muted mr-1 font-medium hidden sm:inline">Presets:</span>
            <button
              type="button"
              onClick={() => handlePriorityChange(priorityFilter === 'Urgent' ? 'All' : 'Urgent')}
              aria-pressed={priorityFilter === 'Urgent'}
              className={cn(
                "min-h-[44px] sm:min-h-[34px] px-3 py-1.5 rounded-md font-semibold transition-colors flex items-center gap-1.5 border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent",
                priorityFilter === 'Urgent'
                  ? "bg-admin-urgent-bg text-admin-urgent-fg border-admin-urgent-border"
                  : "bg-admin-bg-subtle text-admin-text-secondary border-admin-border hover:text-admin-text-primary"
              )}
            >
              <Flame size={12} className={priorityFilter === 'Urgent' ? 'text-admin-urgent-fg' : 'text-admin-waiting-text'} />
              <span>Urgent</span>
            </button>
            <button
              type="button"
              onClick={() => handleStatusChange(statusFilter === 'Waiting for Materials' ? 'All' : 'Waiting for Materials')}
              aria-pressed={statusFilter === 'Waiting for Materials'}
              className={cn(
                "min-h-[44px] sm:min-h-[34px] px-3 py-1.5 rounded-md font-semibold transition-colors flex items-center gap-1.5 border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent",
                statusFilter === 'Waiting for Materials'
                  ? "bg-admin-waiting-bg text-admin-waiting-text border-admin-waiting-border"
                  : "bg-admin-bg-subtle text-admin-text-secondary border-admin-border hover:text-admin-text-primary"
              )}
            >
              <Clock size={12} className={statusFilter === 'Waiting for Materials' ? 'text-admin-waiting-text' : 'text-admin-waiting-text'} />
              <span>Waiting Parts</span>
            </button>
          </div>

          {/* Toggle More Filters Drawer Button */}
          <Button 
            variant={isFilterExpanded || secondaryFilterCount > 0 ? "secondary" : "outline"} 
            size="sm" 
            onClick={() => setIsFilterExpanded(!isFilterExpanded)} 
            leftIcon={<SlidersHorizontal size={14} />} 
            className="ml-auto"
            aria-expanded={isFilterExpanded}
          >
            <span>Filters</span>
            {secondaryFilterCount > 0 && (
              <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-admin-accent-subtle text-admin-accent-text text-xs font-bold border border-admin-border tabular-nums">
                {secondaryFilterCount}
              </span>
            )}
            {isFilterExpanded ? <ChevronUp size={14} className="ml-1" /> : <ChevronDown size={14} className="ml-1" />}
          </Button>
        </div>

        {/* Collapsible Secondary Filter Drawer */}
        {isFilterExpanded && (
          <div className="pt-3 border-t border-admin-border">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-admin-text-muted">
                Secondary Filters
              </span>
              {secondaryFilterCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setTechFilter('All');
                    setPriorityFilter('All');
                    setDateFrom('');
                    setDateTo('');
                    setCurrentPage(1);
                  }}
                  className="text-xs text-admin-accent-text hover:underline font-semibold"
                >
                  Reset secondary
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-admin-text-muted mb-1">Technician</label>
                <Select
                  aria-label="Filter by Technician"
                  value={techFilter}
                  onChange={(e) => handleTechChange(e.target.value)}
                  className="h-9 text-sm w-full"
                >
                  <option value="All">All Technicians</option>
                  {technicians.map(t => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </Select>
              </div>

              <div>
                <label className="block text-xs font-medium text-admin-text-muted mb-1">Priority</label>
                <Select
                  aria-label="Filter by Priority"
                  value={priorityFilter}
                  onChange={(e) => handlePriorityChange(e.target.value)}
                  className="h-9 text-sm w-full"
                >
                  <option value="All">All Priorities</option>
                  {JOB_PRIORITIES.map(p => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </Select>
              </div>

              <div>
                <label className="block text-xs font-medium text-admin-text-muted mb-1">From Date</label>
                <Input 
                  type="date" 
                  aria-label="From Date"
                  value={dateFrom}
                  onChange={(e) => handleDateFromChange(e.target.value)}
                  className="h-9 text-sm w-full"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-admin-text-muted mb-1">To Date</label>
                <Input 
                  type="date" 
                  aria-label="To Date"
                  value={dateTo}
                  onChange={(e) => handleDateToChange(e.target.value)}
                  className="h-9 text-sm w-full"
                />
              </div>
            </div>
          </div>
        )}

        {/* Active Filters Summary Bar */}
        <ActiveFiltersBar filters={activeFilters} onClearAll={handleClearFilters} />
      </Card>

      {/* Main Table Content */}
      {error ? (
        <ErrorState message={error} onRetry={fetchJobs} />
      ) : (
        <DataTable
          data={jobs}
          columns={jobColumns}
          keyExtractor={(job) => job.id}
          onRowClick={openJobDetail}
          isLoading={loading}
          skeletonRows={6}
          skeletonCols={6}
          emptyState={
            <EmptyState
              icon={<Briefcase size={40} className="text-admin-text-muted" />}
              heading="No jobs found"
              subtext="No repair jobs match your current filter criteria."
              asCard={false}
              action={<Button variant="outline" size="sm" onClick={handleClearFilters}>Clear Filters</Button>}
            />
          }
          renderMobileCard={(job) => (
            <div className="space-y-2.5 min-w-0">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-xs text-admin-text-primary">{job.job_code}</span>
                    <StatusBadge status={job.status} />
                    <PriorityBadge priority={job.priority} />
                  </div>
                  <p className="font-semibold text-sm text-admin-text-primary truncate mt-1">{job.customer_name}</p>
                  <p className="text-xs text-admin-text-muted truncate">{job.customer_contact}</p>
                </div>
                <span className="text-[11px] text-admin-text-muted shrink-0">{formatDate(job.created_at)}</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-admin-text-secondary">
                <span className="truncate">
                  Tech: {getTechNamesLabel(job)} · {job.device_type || (job as { device_type_id?: string | null }).device_type_id || 'Device'}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => openReassign(e, job)}
                    className="min-h-[44px] px-2 text-xs text-admin-accent-text hover:underline font-semibold inline-flex items-center cursor-pointer"
                  >
                    Reassign
                  </button>
                  {canMarkJobDelivered(role, job.status) && (
                    <Button
                      size="sm"
                      onClick={(e) => handleRequestMarkDelivered(e, job)}
                      isLoading={checkingDeliverId === job.id}
                      disabled={checkingDeliverId === job.id}
                      leftIcon={<CheckCircle2 size={13} />}
                      className="bg-admin-success hover:bg-admin-completed-text text-white border-transparent px-3 text-xs"
                    >
                      Mark as Delivered
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}
          footer={
            jobs.length > 0 ? (
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
              />
            ) : undefined
          }
        />
      )}

      {/* Reassign Modal */}
      {reassignJob && (
        <ReassignTechnicianModal 
          job={reassignJob}
          technicians={technicians}
          onClose={() => setReassignJob(null)}
          onSuccess={() => {
            setReassignJob(null);
            fetchJobs();
          }}
        />
      )}

      {deliverConfirm && (
        <ConfirmationModal
          title="Mark as Delivered"
          message={
            deliverConfirm.pendingBalance > 0
              ? `Payment Pending: ${formatCurrency(deliverConfirm.pendingBalance)} is still unpaid on ${deliverConfirm.job.job_code} (${deliverConfirm.job.customer_name}). Proceed with marking this job as Delivered?`
              : !deliverConfirm.hasInvoice &&
                  deliverConfirm.job.status !== 'Not Repairable' &&
                  deliverConfirm.job.status !== 'Cancelled'
                ? `No invoice has been generated yet for ${deliverConfirm.job.job_code} (${deliverConfirm.job.customer_name}). Proceed with marking this job as Delivered?`
                : `Confirm marking ${deliverConfirm.job.job_code} (${deliverConfirm.job.customer_name}) as Delivered?`
          }
          confirmText={deliverSaving ? 'Saving...' : 'Mark as Delivered'}
          isDestructive={false}
          onConfirm={handleConfirmDeliver}
          onCancel={() => !deliverSaving && setDeliverConfirm(null)}
        />
      )}
    </div>
  );
}

export default function JobsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-admin-text-muted">Loading jobs...</div>}>
      <JobsPageContent />
    </Suspense>
  );
}
