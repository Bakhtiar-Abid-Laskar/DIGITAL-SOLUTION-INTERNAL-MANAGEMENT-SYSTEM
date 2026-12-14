"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/lib/supabase";
import { Search, History, DollarSign, Cloud, ExternalLink, Users, Download, Wrench, Package, TrendingUp, TrendingDown, X, Lock } from "lucide-react";
import dynamic from 'next/dynamic';

const TechPerformanceChart = dynamic(() => import('@/components/dashboard/TechPerformanceChart'), {
  ssr: false,
  loading: () => <div className="h-[280px] w-full animate-pulse rounded-lg bg-slate-100" />
});
const RevenueChart = dynamic(() => import('@/components/dashboard/RevenueChart'), {
  ssr: false,
  loading: () => <div className="h-[280px] w-full animate-pulse rounded-lg bg-slate-100" />
});
import {
  buildSafeOrIlikeClause,
  formatCurrency,
  formatInvoiceCode,
  getAttendanceDateIST,
  getCurrentMonth,
  getISTDateKey,
  getISTLastNDaysWindow,
  getISTMonthRangeUTC,
  isInvoiceExcludedFromTotals,
  POSTGREST_NON_COLLECTIBLE_INVOICE_STATUS_LIST,
  sanitizeSearchTerm,
  useDebounceValue,
} from '@repairshop/shared';
import { formatDate } from '@/utils/formatDate';
import { useToast } from "@/components/common/ToastProvider";
import { Pagination } from "@/components/common/Pagination";
import { PageHeader } from "@/components/common/PageHeader";
import { StatCard } from "@/components/common/StatCard";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/common/Card";
import { Button } from "@/components/common/Button";
import { Input } from "@/components/common/Input";
import { FILTER_FIELD_CLASSES } from "@/components/common/SearchFilterBar";
import { DataTableSkeleton } from "@/components/common/Skeleton";
import { EmptyState } from "@/components/common/EmptyState";
import { Badge } from "@/components/common/Badge";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Tabs } from "@/components/common/Tabs";
import { DataTable } from "@/components/common/DataTable";
import { TechnicianPerformanceSection } from "@/components/reports/TechnicianPerformanceSection";
import { useRouter } from "next/navigation";

export default function ReportsPage() {
  const router = useRouter();
  const { role, isLoading: authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState("tech"); 
  const [exporting, setExporting] = useState(false);
  const { showToast } = useToast();
  
  // Tech Performance State
  const [techData, setTechData] = useState<{name: string, count: number, id: string}[]>([]);
  const [techLoading, setTechLoading] = useState(true);
  const [techMonth, setTechMonth] = useState(() => getCurrentMonth());

  // Customer History State
  const [customerSearch, setCustomerSearch] = useState("");
  const debouncedCustomerSearch = useDebounceValue(customerSearch, 300);
  const [customerJobs, setCustomerJobs] = useState<any[]>([]);
  const [customerLoading, setCustomerLoading] = useState(false);
  const [customerPage, setCustomerPage] = useState(1);
  const [customerTotalPages, setCustomerTotalPages] = useState(1);
  const customerReqSeqRef = useRef(0);
  const PAGE_SIZE = 20;

  // Revenue State
  const [revenueData, setRevenueData] = useState<{
    totalRevenue: number;
    totalCollected: number;
    totalLabour: number;
    totalParts: number;
    totalExpenses: number;
    netRevenue: number;
    recentBills: any[];
  } | null>(null);
  const [revenueLoading, setRevenueLoading] = useState(true);

  // Drive Export State
  const [exportMonth, setExportMonth] = useState(() => {
    const [y, m] = getCurrentMonth().split('-').map(Number);
    const prevY = m === 1 ? y - 1 : y;
    const prevM = m === 1 ? 12 : m - 1;
    return `${prevY}-${String(prevM).padStart(2, '0')}`;
  });
  const [exportJobs, setExportJobs] = useState<any[]>([]);
  const [exportLoading, setExportLoading] = useState(false);
  const [triggeringExport, setTriggeringExport] = useState<string | null>(null);

  const fetchTechPerformance = useCallback(async (cancelled = false) => {
    if (!cancelled) setTechLoading(true);
    try {
      const monthRange = getISTMonthRangeUTC(techMonth);
      if (!monthRange.isValid || !monthRange.startUtcIso || !monthRange.endExclusiveUtcIso) {
        if (!cancelled) setTechData([]);
        return;
      }

      const { data: jobs } = await supabase
        .from('jobs')
        .select('id, technician_id, users!jobs_technician_id_fkey(name), job_technicians(technician_id, removed_at, technician:users!job_technicians_technician_id_fkey(name))')
        .eq('status', 'Completed')
        .gte('completed_at', monthRange.startUtcIso)
        .lt('completed_at', monthRange.endExclusiveUtcIso);

      if (cancelled) return;
      if (jobs) {
        const counts: Record<string, {name: string, count: number, id: string}> = {};
        jobs.forEach((job: any) => {
          const creditedTechs = new Map<string, string>();
          if (job.technician_id) {
            creditedTechs.set(job.technician_id, job.users?.name || 'Unknown');
          }
          (job.job_technicians || []).forEach((jt: any) => {
            if (jt.technician_id && !jt.removed_at) {
              creditedTechs.set(jt.technician_id, jt.technician?.name || creditedTechs.get(jt.technician_id) || 'Unknown');
            }
          });
          creditedTechs.forEach((name, id) => {
            if (!counts[id]) {
              counts[id] = { id, name, count: 0 };
            }
            counts[id].count++;
          });
        });
        setTechData(Object.values(counts).sort((a, b) => b.count - a.count));
      }
    } finally {
      if (!cancelled) setTechLoading(false);
    }
  }, [techMonth]);

  const fetchRevenueData = useCallback(async (cancelled = false) => {
    if (!cancelled) setRevenueLoading(true);
    try {
      const { startUtcIso } = getISTLastNDaysWindow(30);

      const [billsRes, collectedRes, expensesRes] = await Promise.all([
        supabase
          .from('invoices')
          .select('*, invoice_items(*), jobs!left(job_code, customer_name, completed_at)')
          .not('status', 'in', POSTGREST_NON_COLLECTIBLE_INVOICE_STATUS_LIST)
          .gte('created_at', startUtcIso)
          .order('created_at', { ascending: false }),
        supabase
          .from('invoice_payments')
          .select('amount, created_at, invoice:invoice_id(status)')
          .gte('created_at', startUtcIso),
        supabase
          .from('payments')
          .select('id, type, amount, created_at')
          .in('type', ['materials_purchase', 'daily_expenditure', 'office_development', 'staff_salary'])
          .gte('created_at', startUtcIso),
      ]);

      if (cancelled) return;
      const bills = billsRes.data || [];
      const totalRevenue = bills.reduce((acc, b) => acc + (Number(b.grand_total) || 0), 0);
      const totalCollected = (collectedRes.data || [])
        .filter((p: any) => !isInvoiceExcludedFromTotals(p.invoice?.status, { excludeDraft: true }))
        .reduce((acc: number, p: any) => acc + (Number(p.amount) || 0), 0);
      const totalExpenses = (expensesRes.data || []).reduce((acc, p: any) => acc + (Number(p.amount) || 0), 0);

      const isLabourItem = (item: any) => {
        const name = (item.item_name || '').toLowerCase();
        return !item.product_id || name.includes('labour') || name.includes('labor') || name.includes('service');
      };

      const totalLabour = bills.reduce((acc, b) => {
        const labourItems = b.invoice_items?.filter(isLabourItem) || [];
        return acc + labourItems.reduce((sum: number, item: any) => 
          sum + Number(item.line_total || (item.quantity * item.selling_rate) || 0), 0);
      }, 0);

      const totalParts = bills.reduce((acc, b) => {
        const partsItems = b.invoice_items?.filter((i: any) => !isLabourItem(i)) || [];
        return acc + partsItems.reduce((sum: number, item: any) => 
          sum + Number(item.line_total || (item.quantity * item.selling_rate) || 0), 0);
      }, 0);

      setRevenueData({
        totalRevenue,
        totalCollected,
        totalLabour,
        totalParts,
        totalExpenses,
        netRevenue: totalCollected - totalExpenses,
        recentBills: bills
      });
    } finally {
      if (!cancelled) setRevenueLoading(false);
    }
  }, []);

  const exportPollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopExportPolling = useCallback(() => {
    if (exportPollIntervalRef.current) {
      clearInterval(exportPollIntervalRef.current);
      exportPollIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopExportPolling();
    };
  }, [stopExportPolling]);

  const pollExportStatus = useCallback((type: 'monthly-data' | 'attendance-report', monthStr: string) => {
    stopExportPolling();
    let attempts = 0;
    const maxAttempts = 30; // 30 * 3s = 90s max polling timeout

    exportPollIntervalRef.current = setInterval(async () => {
      attempts++;
      try {
        const { data } = await supabase.from('export_jobs_latest').select('*');
        if (data) {
          setExportJobs(data);
          const currentJob = data.find((j: any) => j.type === type);
          if (currentJob) {
            if (currentJob.status === 'success') {
              stopExportPolling();
              showToast(
                `${type === 'monthly-data' ? 'Monthly Data' : 'Attendance'} export for ${monthStr} completed!`,
                'success',
                currentJob.drive_link
                  ? {
                      action: {
                        label: 'View in Drive',
                        onClick: () => window.open(currentJob.drive_link, '_blank'),
                      },
                    }
                  : undefined
              );
              return;
            }
            if (currentJob.status === 'failed') {
              stopExportPolling();
              showToast(
                `Export failed: ${currentJob.error_message || 'An error occurred during export'}`,
                'error'
              );
              return;
            }
          }
        }
      } catch (pollErr) {
        console.warn('Error polling export status:', pollErr);
      }

      if (attempts >= maxAttempts) {
        stopExportPolling();
        showToast('Export is still processing in the background. Check back shortly.', 'info');
      }
    }, 3000);
  }, [showToast, stopExportPolling]);

  const fetchExportJobs = useCallback(async (cancelled = false) => {
    if (!cancelled) setExportLoading(true);
    try {
      const { data } = await supabase.from('export_jobs_latest').select('*');
      if (cancelled) return;
      if (data) setExportJobs(data);
    } finally {
      if (!cancelled) setExportLoading(false);
    }
  }, []);

  const handleTriggerExport = async (type: 'monthly-data' | 'attendance-report') => {
    setTriggeringExport(type);
    try {
      const endpoint = type === 'monthly-data' ? 'export-monthly-data' : 'export-attendance-reports';
      const { error } = await supabase.functions.invoke(endpoint, {
        body: { month: exportMonth }
      });
      if (error) throw error;
      showToast(`Export for ${exportMonth} started. Tracking progress...`, 'info');
      await fetchExportJobs();
      pollExportStatus(type, exportMonth);
    } catch (err: any) {
      console.error("FULL EXPORT ERROR:", err);
      let errMsg = err.message;
      if (err.context && typeof err.context.text === 'function') {
        try {
          const text = await err.context.text();
          errMsg = text;
        } catch (e) {}
      }
      showToast(`Failed to trigger export: ${errMsg}`, 'error');
    } finally {
      setTriggeringExport(null);
    }
  };

  const fetchCustomerJobs = useCallback(async (query: string, page = 1, cancelled = false) => {
    const reqId = ++customerReqSeqRef.current;
    const trimmed = sanitizeSearchTerm(query);
    const orClause = buildSafeOrIlikeClause(
      ['job_code', 'customer_name'],
      trimmed,
      ['customer_contact']
    );
    if (!trimmed || !orClause) {
      setCustomerJobs([]);
      setCustomerTotalPages(1);
      setCustomerLoading(false);
      return;
    }
    if (!cancelled) setCustomerLoading(true);
    try {
      const from = (page - 1) * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;

      const { data, error, count } = await supabase
        .from('jobs')
        .select('*', { count: 'exact' })
        .or(orClause)
        .order('created_at', { ascending: false })
        .range(from, to);

      if (cancelled || reqId !== customerReqSeqRef.current) return;
      if (error) throw error;
      setCustomerJobs(data || []);
      if (count !== null) setCustomerTotalPages(Math.ceil(count / PAGE_SIZE) || 1);
    } catch (err: any) {
      if (cancelled || reqId !== customerReqSeqRef.current) return;
      showToast('Error searching customer history.', 'error');
    } finally {
      if (!cancelled && reqId === customerReqSeqRef.current) setCustomerLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    let cancelled = false;
    if (role !== 'admin') return;
    if (activeTab === "tech") fetchTechPerformance(cancelled);
    if (activeTab === "revenue") fetchRevenueData(cancelled);
    if (activeTab === "export") fetchExportJobs(cancelled);
    return () => { cancelled = true; };
  }, [role, activeTab, fetchTechPerformance, fetchRevenueData, fetchExportJobs]);

  // Reset page to 1 when debounced query changes
  useEffect(() => {
    setCustomerPage(1);
  }, [debouncedCustomerSearch]);

  useEffect(() => {
    let cancelled = false;
    if (role !== 'admin') return;
    if (activeTab === "customer") {
      fetchCustomerJobs(debouncedCustomerSearch, customerPage, cancelled);
    }
    return () => { cancelled = true; };
  }, [role, activeTab, debouncedCustomerSearch, customerPage, fetchCustomerJobs]);


  const handleClearCustomerSearch = () => {
    setCustomerSearch("");
    setCustomerJobs([]);
    setCustomerTotalPages(1);
    setCustomerPage(1);
  };

  const onSearchSubmit = () => {
    setCustomerPage(1);
    fetchCustomerJobs(customerSearch, 1);
  };

  const handleExportCSV = async () => {
    setExporting(true);
    let csvData = "";
    let filename = `report_${activeTab}_${getAttendanceDateIST()}.csv`;

    if (activeTab === "tech") {
      csvData = "Technician,Completed Jobs\n" + techData.map(t => `"${t.name}",${t.count}`).join("\n");
    } else if (activeTab === "customer") {
      if (customerJobs.length === 0) {
        showToast("No customer jobs to export.", "info");
        setExporting(false);
        return;
      }
      csvData = "Job Code,Customer,Contact,Device,Status,Created At\n" + 
        customerJobs.map(j => `"${j.job_code}","${j.customer_name}","${j.customer_contact}","${j.device_type}","${j.status}","${j.created_at}"`).join("\n");
    } else if (activeTab === "revenue") {
      if (!revenueData || revenueData.recentBills.length === 0) {
        showToast("No revenue data to export.", "info");
        setExporting(false);
        return;
      }
      const isLabour = (item: any) => {
        const name = (item.item_name || '').toLowerCase();
        return !item.product_id || name.includes('labour') || name.includes('labor') || name.includes('service');
      };
      csvData = "Job Code,Customer,Grand Total,Labour,Parts,Paid,Created At\n" + 
        revenueData.recentBills.map(b => {
          const labourTotal = b.invoice_items?.filter(isLabour).reduce((sum: number, i: any) => sum + Number(i.line_total || (i.quantity * i.selling_rate) || 0), 0) || 0;
          const partsTotal = b.invoice_items?.filter((i: any) => !isLabour(i)).reduce((sum: number, i: any) => sum + Number(i.line_total || (i.quantity * i.selling_rate) || 0), 0) || 0;
          return `"${b.jobs?.job_code || formatInvoiceCode(b.invoice_code, b.created_at)}","${b.jobs?.customer_name || b.customer_name}",${b.grand_total},${labourTotal},${partsTotal},${b.status === 'paid'},"${b.created_at}"`;
        }).join("\n");
    }

    const blob = new Blob([csvData], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setExporting(false);
  };

  // Group recent bills by date for clean daily revenue trend
  const dailyRevenueTrend = useMemo(() => {
    if (!revenueData?.recentBills || revenueData.recentBills.length === 0) return [];

    const dayMap = new Map<string, { date: string; revenue: number; invoiceCount: number }>();

    const sorted = [...revenueData.recentBills].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );

    for (const bill of sorted) {
      if (!bill.created_at) continue;
      const dayKey = getISTDateKey(bill.created_at);
      if (!dayKey) continue;
      const label = formatDate(bill.created_at).substring(0, 6);

      const existing = dayMap.get(dayKey);
      if (existing) {
        existing.revenue += Number(bill.grand_total) || 0;
        existing.invoiceCount += 1;
      } else {
        dayMap.set(dayKey, {
          date: label,
          revenue: Number(bill.grand_total) || 0,
          invoiceCount: 1,
        });
      }
    }

    return Array.from(dayMap.values()).map((item) => ({
      date: item.date,
      revenue: Math.round(item.revenue * 100) / 100,
      invoiceCount: item.invoiceCount,
    }));
  }, [revenueData?.recentBills]);

  const tabs = [
    { id: "tech", label: "Technician Performance", icon: <Users size={16} /> },
    { id: "customer", label: "Customer History", icon: <History size={16} /> },
    { id: "revenue", label: "Revenue", icon: <DollarSign size={16} /> },
    { id: "export", label: "Drive Exports", icon: <Cloud size={16} /> },
  ];

  if (authLoading) return <DataTableSkeleton rows={6} cols={4} />;

  if (role !== 'admin') {
    return (
      <div className="h-full flex items-center justify-center">
        <EmptyState 
          icon={<Lock className="w-12 h-12 text-admin-urgent-fg" />}
          heading="Access Denied"
          subtext="Reports and analytics are restricted to administrators only."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 w-full max-w-full min-w-0">
      <PageHeader 
        title="Reports & Analytics" 
        description="Analyze shop operational metrics, technician productivity, and revenue trends."
        actions={
          <Button onClick={handleExportCSV} isLoading={exporting} variant="outline" size="sm" leftIcon={<Download size={14} />}>
            Export CSV
          </Button>
        }
      />

      <Tabs items={tabs} activeId={activeTab} onChange={setActiveTab} />

      <div className="flex-1">
        {/* TECH TAB */}
        {activeTab === "tech" && (
          <div className="space-y-6">
            <TechnicianPerformanceSection />

            {techLoading ? (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <div className="h-96 bg-admin-bg-surface border border-admin-border rounded-xl skeleton-pulse" />
                <DataTableSkeleton rows={5} cols={2} hasFilterBar={false} />
              </div>
            ) : techData.length === 0 ? (
              <EmptyState 
                icon={<Users size={40} className="text-admin-text-muted" />}
                heading="No data available"
                subtext="No jobs have been completed this month yet."
              />
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <Card noAccentLine className="h-96 flex flex-col border border-admin-border bg-admin-bg-surface rounded-lg shadow-xs">
                  <CardHeader className="flex flex-wrap items-center justify-between gap-3 pb-2">
                    <CardTitle className="text-base font-semibold">Jobs Completed</CardTitle>
                    <div className={FILTER_FIELD_CLASSES.month}>
                      <Input 
                        type="month" 
                        value={techMonth} 
                        onChange={(e) => setTechMonth(e.target.value)} 
                        className="w-full h-10 sm:h-9 text-sm"
                        aria-label="Filter Tech Month"
                      />
                    </div>
                  </CardHeader>
                  <CardContent className="flex-1 pb-4">
                    <TechPerformanceChart data={techData} />
                  </CardContent>
                </Card>
                <Card noAccentLine className="flex flex-col border border-admin-border bg-admin-bg-surface rounded-lg shadow-xs min-w-0">
                  <CardHeader className="pb-3 border-b border-admin-border">
                    <CardTitle className="text-base font-semibold">Technician Productivity</CardTitle>
                  </CardHeader>
                  <DataTable
                    data={techData}
                    keyExtractor={(tech) => tech.id}
                    className="border-0 rounded-none shadow-none"
                    columns={[
                      {
                        key: 'name',
                        header: 'Technician',
                        width: 'w-[70%]',
                        cell: (tech) => (
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-7 h-7 shrink-0 rounded-full bg-admin-accent-dim text-admin-accent border border-admin-accent/20 flex items-center justify-center font-bold text-xs">
                              {tech.name[0]?.toUpperCase() || 'T'}
                            </div>
                            <span className="font-semibold text-admin-text-primary truncate">{tech.name}</span>
                          </div>
                        ),
                      },
                      {
                        key: 'count',
                        header: 'Completed',
                        width: 'w-[30%]',
                        align: 'right',
                        cell: (tech) => (
                          <span className="font-bold text-admin-text-primary font-mono text-base">{tech.count}</span>
                        ),
                      },
                    ]}
                  />
                </Card>
              </div>
            )}
          </div>
        )}

        {/* CUSTOMER TAB */}
        {activeTab === "customer" && (
          <Card noAccentLine className="min-h-[460px] flex flex-col border border-admin-border bg-admin-bg-surface rounded-lg shadow-xs">
            <CardHeader className="border-b border-admin-border pb-4">
              <CardTitle className="text-base font-semibold">Customer Repair History</CardTitle>
              <div className="flex items-center gap-3 max-w-lg mt-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-admin-text-muted pointer-events-none" size={16} />
                  <Input 
                    type="text" 
                    placeholder="Search by job code, customer name, or phone..."
                    value={customerSearch}
                    onChange={(e) => {
                      setCustomerSearch(e.target.value);
                      setCustomerPage(1);
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && onSearchSubmit()}
                    className="pl-9 pr-9 h-10 text-sm"
                    aria-label="Customer Search"
                  />
                  {customerSearch.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearCustomerSearch}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-admin-text-muted hover:text-admin-text-primary p-0.5 rounded transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-admin-accent"
                      aria-label="Clear customer search"
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>
                <Button size="sm" onClick={onSearchSubmit} isLoading={customerLoading} className="h-10 px-4">
                  Search
                </Button>
              </div>
            </CardHeader>
            
            {customerLoading ? (
              <DataTableSkeleton rows={5} cols={5} hasFilterBar={false} />
            ) : (
              <DataTable
                data={customerJobs}
                keyExtractor={(job) => job.id}
                onRowClick={(job) => router.push(`/jobs/${job.id}`)}
                className="border-0 rounded-none shadow-none"
                columns={[
                  {
                    key: 'job_code',
                    header: 'Job',
                    width: 'w-[18%]',
                    cell: (job) => (
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-xs text-admin-text-primary truncate">{job.job_code}</div>
                        <div className="text-[11px] text-admin-text-muted truncate">{formatDate(job.created_at)}</div>
                      </div>
                    ),
                  },
                  {
                    key: 'customer',
                    header: 'Customer',
                    width: 'w-[30%]',
                    cell: (job) => (
                      <div className="min-w-0">
                        <div className="font-semibold text-admin-text-primary truncate">{job.customer_name}</div>
                        <div className="text-xs text-admin-text-muted truncate">{job.customer_contact}</div>
                      </div>
                    ),
                  },
                  {
                    key: 'device',
                    header: 'Device',
                    width: 'w-[28%]',
                    hideBelow: 'lg',
                    cell: (job) => (
                      <span className="text-admin-text-secondary truncate block">
                        {job.device_type || job.device_type_id || '—'}
                      </span>
                    ),
                  },
                  {
                    key: 'status',
                    header: 'Status',
                    width: 'w-[24%]',
                    cell: (job) => <StatusBadge status={job.status} />,
                  },
                ]}
                emptyState={
                  <EmptyState
                    icon={<History size={40} className="text-admin-text-muted" />}
                    heading={customerSearch.trim() ? 'No jobs found' : 'Customer Repair History'}
                    subtext={
                      customerSearch.trim()
                        ? 'No jobs found matching this query.'
                        : 'Enter a customer name or phone number above to view past repair history.'
                    }
                    asCard={false}
                  />
                }
                footer={
                  customerJobs.length > 0 ? (
                    <Pagination currentPage={customerPage} totalPages={customerTotalPages} onPageChange={setCustomerPage} />
                  ) : undefined
                }
              />
            )}
          </Card>
        )}

        {/* REVENUE TAB */}
        {activeTab === "revenue" && (
          <div className="space-y-4">
            {revenueLoading ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="h-28 bg-admin-bg-surface border border-admin-border rounded-xl skeleton-pulse" />
                  ))}
                </div>
                <div className="h-80 bg-admin-bg-surface border border-admin-border rounded-xl skeleton-pulse" />
                <DataTableSkeleton rows={4} cols={5} hasFilterBar={false} />
              </div>
            ) : revenueData ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <StatCard
                    title="Total Billed (30d)"
                    value={formatCurrency(revenueData.totalRevenue)}
                    detail="Issued invoice value"
                    icon={<TrendingUp size={18} />}
                    tone="primary"
                  />
                  <StatCard
                    title="Total Collected (30d)"
                    value={formatCurrency(revenueData.totalCollected)}
                    detail="Payments received in period"
                    icon={<DollarSign size={18} />}
                    tone="success"
                  />
                  <StatCard
                    title="Labour Revenue"
                    value={formatCurrency(revenueData.totalLabour)}
                    detail="Service charge total"
                    icon={<Wrench size={18} />}
                    tone="info"
                  />
                  <StatCard
                    title="Parts Revenue"
                    value={formatCurrency(revenueData.totalParts)}
                    detail="Materials & inventory total"
                    icon={<Package size={18} />}
                    tone="warning"
                  />
                  <StatCard
                    title="Expenses (30d)"
                    value={formatCurrency(revenueData.totalExpenses)}
                    detail="Recorded shop expenses"
                    icon={<TrendingDown size={18} />}
                    tone="danger"
                  />
                  <StatCard
                    title="Net Cash (30d)"
                    value={formatCurrency(revenueData.netRevenue)}
                    detail="Collected minus expenses"
                    icon={<DollarSign size={18} />}
                    tone={revenueData.netRevenue >= 0 ? 'success' : 'danger'}
                  />
                </div>
                
                <Card noAccentLine className="h-80 flex flex-col border border-admin-border bg-admin-bg-surface rounded-lg shadow-xs">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base font-semibold">Revenue Trend</CardTitle>
                  </CardHeader>
                  <CardContent className="flex-1 pb-4">
                    {dailyRevenueTrend.length > 0 ? (
                      <RevenueChart data={dailyRevenueTrend} />
                    ) : (
                      <EmptyState heading="No Data" subtext="No revenue data available to graph." asCard={false} />
                    )}
                  </CardContent>
                </Card>

                <Card noAccentLine className="flex flex-col border border-admin-border bg-admin-bg-surface rounded-lg shadow-xs min-w-0">
                  <CardHeader className="pb-3 border-b border-admin-border">
                    <CardTitle className="text-base font-semibold">Recent Invoices</CardTitle>
                  </CardHeader>
                  <DataTable
                    data={revenueData.recentBills}
                    keyExtractor={(bill) => bill.id}
                    className="border-0 rounded-none shadow-none"
                    columns={[
                      {
                        key: 'code',
                        header: 'Job / Invoice',
                        width: 'w-[24%]',
                        cell: (bill) => (
                          <div className="min-w-0">
                            <div className="font-mono font-bold text-xs text-admin-text-primary truncate">
                              {bill.jobs?.job_code || formatInvoiceCode(bill.invoice_code, bill.created_at)}
                            </div>
                            <div className="text-[11px] text-admin-text-muted truncate">{formatDate(bill.created_at)}</div>
                          </div>
                        ),
                      },
                      {
                        key: 'customer',
                        header: 'Customer',
                        width: 'w-[34%]',
                        cell: (bill) => (
                          <span className="text-admin-text-secondary truncate block">
                            {bill.jobs?.customer_name || bill.customer_name}
                          </span>
                        ),
                      },
                      {
                        key: 'amount',
                        header: 'Amount',
                        width: 'w-[22%]',
                        align: 'right',
                        cell: (bill) => (
                          <span className="font-bold text-admin-text-primary">
                            {formatCurrency(bill.grand_total || 0)}
                          </span>
                        ),
                      },
                      {
                        key: 'status',
                        header: 'Status',
                        width: 'w-[20%]',
                        align: 'center',
                        cell: (bill) => (
                          <Badge variant={bill.status === 'paid' ? 'success' : 'danger'}>
                            {bill.status === 'paid' ? 'PAID' : 'UNPAID'}
                          </Badge>
                        ),
                      },
                    ]}
                    emptyState={
                      <EmptyState
                        icon={<DollarSign size={40} className="text-admin-text-muted" />}
                        heading="No invoices found"
                        subtext="No invoices generated this month."
                        asCard={false}
                      />
                    }
                  />
                </Card>
              </>
            ) : (
              <EmptyState 
                icon={<DollarSign size={40} className="text-admin-text-muted" />}
                heading="No Data"
                subtext="Could not load revenue data."
              />
            )}
          </div>
        )}

        {/* DRIVE EXPORTS TAB */}
        {activeTab === "export" && (
          <div className="space-y-4">
            <Card noAccentLine className="border border-admin-border bg-admin-bg-surface rounded-lg shadow-xs">
              <CardHeader className="flex flex-wrap items-center justify-between gap-3 border-b border-admin-border pb-4">
                <div>
                  <CardTitle className="text-base font-semibold">Google Drive Exports</CardTitle>
                  <p className="text-xs text-admin-text-muted mt-0.5">
                    Trigger manual exports of your shop data to Google Drive.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <span className="text-xs font-semibold text-admin-text-muted shrink-0">Target Month:</span>
                  <div className={FILTER_FIELD_CLASSES.month}>
                    <Input 
                      type="month" 
                      value={exportMonth} 
                      onChange={(e) => setExportMonth(e.target.value)} 
                      className="w-full h-10 sm:h-9 text-sm"
                      aria-label="Target Export Month"
                    />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-6 space-y-4">
                {/* Monthly Data */}
                <div className="border border-admin-border bg-admin-bg-subtle/30 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h3 className="font-semibold text-admin-text-primary">Monthly Data Export</h3>
                    <p className="text-xs text-admin-text-secondary mt-1 max-w-md">
                      Exports Jobs, Sales, and an Inventory snapshot to a single Excel workbook.
                    </p>
                    {(() => {
                      const job = exportJobs.find(j => j.type === 'monthly-data');
                      if (!job) return null;
                      return (
                        <div className="mt-3 flex items-center gap-3 text-xs">
                          <StatusBadge status={job.status === 'running' ? 'In Progress' : job.status === 'success' ? 'Completed' : 'Cancelled'} />
                          <span className="text-admin-text-muted font-medium">
                            {formatDate(job.started_at)}
                          </span>
                          {job.status === 'success' && job.drive_link && (
                            <a href={job.drive_link} target="_blank" rel="noreferrer" className="text-admin-accent-text hover:underline flex items-center gap-1 font-semibold">
                              View in Drive <ExternalLink size={12} />
                            </a>
                          )}
                          {job.status === 'failed' && (
                            <span className="text-admin-urgent-fg font-semibold" title={job.error_message}>Error occurred</span>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                  <Button 
                    size="sm"
                    onClick={() => handleTriggerExport('monthly-data')} 
                    isLoading={triggeringExport === 'monthly-data'}
                    disabled={triggeringExport !== null || exportJobs.find(j => j.type === 'monthly-data')?.status === 'running'}
                  >
                    Export {exportMonth} Data
                  </Button>
                </div>

                {/* Attendance Reports */}
                <div className="border border-admin-border bg-admin-bg-subtle/30 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h3 className="font-semibold text-admin-text-primary">Attendance Reports Export</h3>
                    <p className="text-xs text-admin-text-secondary mt-1 max-w-md">
                      Generates an individual Excel attendance report for each staff member.
                    </p>
                    {(() => {
                      const job = exportJobs.find(j => j.type === 'attendance-report');
                      if (!job) return null;
                      return (
                        <div className="mt-3 flex items-center gap-3 text-xs">
                          <StatusBadge status={job.status === 'running' ? 'In Progress' : job.status === 'success' ? 'Completed' : 'Cancelled'} />
                          <span className="text-admin-text-muted font-medium">
                            {formatDate(job.started_at)}
                          </span>
                          {job.status === 'success' && job.drive_link && (
                            <a href={job.drive_link} target="_blank" rel="noreferrer" className="text-admin-accent-text hover:underline flex items-center gap-1 font-semibold">
                              View in Drive <ExternalLink size={12} />
                            </a>
                          )}
                          {job.status === 'failed' && (
                            <span className="text-admin-urgent-fg font-semibold" title={job.error_message}>Error occurred</span>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                  <Button 
                    size="sm"
                    onClick={() => handleTriggerExport('attendance-report')} 
                    isLoading={triggeringExport === 'attendance-report'}
                    disabled={triggeringExport !== null || exportJobs.find(j => j.type === 'attendance-report')?.status === 'running'}
                  >
                    Export {exportMonth} Attendance
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
