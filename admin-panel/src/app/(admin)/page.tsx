"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Briefcase,
  CheckCircle2,
  Clock3,
  IndianRupee,
  Package,
  PlusCircle,
  RefreshCw,
  Search,
  ShoppingCart,
  UserCheck,
  Wrench,
} from "lucide-react";
import {
  formatCurrency,
  formatInvoiceCode,
  getInvoiceStatusFilterValues,
  Job,
  JOB_STATUSES,
  OPEN_JOB_STATUSES,
  InvoiceStatus,
  POSTGREST_NON_COLLECTIBLE_INVOICE_STATUS_LIST,
  getDateIST,
  getAttendanceDateIST,
  getCurrentMonth,
  getISTDateKey,
  getISTDateRangeUTC,
  getISTLastNDaysWindow,
  getISTMonthRangeUTC,
  matchesPhoneSearch,
  useDebounceValue,
  computeTechnicianWorkloads,
  TechnicianWorkloadEntry,
  WorkloadJobInput,
  WorkloadLevel,
} from "@repairshop/shared";
import {
  computeOverviewInvoiceKpis,
  computeOverviewJobKpis,
  parseServerJobStatusCounts,
  ServerJobStatusCounts,
} from "@/lib/overviewMetrics";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/components/common/ToastProvider";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/common/Card";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { StatusBadge } from "@/components/common/StatusBadge";
import { PriorityBadge } from "@/components/common/PriorityBadge";
import { TableSkeleton } from "@/components/common/LoadingState";
import { DataTable, DataTableColumn } from "@/components/common/DataTable";
import { TechnicianPerformanceSection } from "@/components/reports/TechnicianPerformanceSection";
import { cn } from "@/lib/utils";

const RevenueChart = dynamic(() => import("@/components/dashboard/RevenueChart"), {
  ssr: false,
  loading: () => <div className="h-[280px] w-full rounded-lg bg-admin-bg-subtle skeleton-pulse" />
});

const WORKLOAD_BAR_COLOR: Record<WorkloadLevel, string> = {
  idle: "bg-admin-info",
  light: "bg-admin-success",
  moderate: "bg-admin-warning",
  swamped: "bg-admin-danger",
};

type Technician = {
  id: string;
  name: string;
  is_active: boolean;
};

type InvoiceRow = {
  id: string;
  invoice_code: string;
  customer_name: string;
  status: InvoiceStatus | string;
  grand_total: number | string | null;
  amount_paid?: number | string | null;
  created_at: string;
  paid_at?: string | null;
};

type PaymentRow = {
  id: string;
  type: string;
  amount: number | string | null;
  description?: string | null;
  created_at: string;
};

type InventoryAlert = {
  id: string;
  name: string;
  sku?: string | null;
  quantity: number;
  threshold: number;
  unit?: string | null;
};

type MaterialReturn = {
  id: string;
  material_name: string;
  quantity: number;
  technician_name: string;
  job_id?: string;
  job_code?: string;
  created_at: string;
  source: "material_allotments" | "job_materials";
};

type DashboardData = {
  jobs: Job[];
  serverJobCounts: ServerJobStatusCounts;
  jobsTodayCount: number | null;
  openJobsTodayCount: number | null;
  openWorkloadJobs: WorkloadJobInput[];
  technicians: Technician[];
  invoices: InvoiceRow[];
  payments: PaymentRow[];
  inventoryAlerts: InventoryAlert[];
  materialReturns: MaterialReturn[];
};

type ActionItem = {
  id: string;
  label: string;
  detail: string;
  href: string;
  tone: "critical" | "warning" | "info";
};

const numberValue = (value: number | string | null | undefined) => Number(value || 0);

const sameDay = (isoDate: string | null | undefined) => {
  if (!isoDate) return false;
  return getDateIST(new Date(isoDate)) === getAttendanceDateIST();
};

const isCurrentMonth = (isoDate: string | null | undefined) => {
  if (!isoDate) return false;
  const currentMonthPrefix = getAttendanceDateIST().slice(0, 7);
  return getDateIST(new Date(isoDate)).startsWith(currentMonthPrefix);
};

const statusQuery = (status: string) => `/jobs?status=${encodeURIComponent(status)}`;
const technicianQuery = (id: string) => `/jobs?technician=${encodeURIComponent(id)}&status=active`;

export default function OverviewPage() {
  const router = useRouter();
  const { profile, sessionUser } = useAuth();
  const { showToast } = useToast();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [returningId, setReturningId] = useState<string | null>(null);
  const [recentSearch, setRecentSearch] = useState("");
  const debouncedRecentSearch = useDebounceValue(recentSearch, 200);
  const [recentStatus, setRecentStatus] = useState("All");
  const [recentTechnician, setRecentTechnician] = useState("All");

  const fetchMaterialReturns = useCallback(async (): Promise<MaterialReturn[]> => {
    const [allotments, fallback] = await Promise.all([
      supabase
        .from("material_allotments")
        .select(`
          id,
          technician_id,
          quantity,
          status,
          allotted_at,
          inventory ( item_name, unit ),
          product:products ( name, unit ),
          technician:users!material_allotments_technician_id_fkey ( name ),
          job:jobs ( id, job_code )
        `)
        .eq("status", "allotted")
        .gt("quantity", 0)
        .order("allotted_at", { ascending: false })
        .limit(8),

      supabase
        .from("job_materials")
        .select(`
          id,
          material_name,
          quantity,
          status,
          checkout_status,
          usage_confirmed_at,
          created_at,
          technician_id,
          job_id,
          technicians:users!job_materials_technician_id_fkey ( name ),
          jobs ( job_code, status )
        `)
        .neq("checkout_status", "confirmed")
        .neq("status", "used")
        .neq("status", "returned")
        .is("usage_confirmed_at", null)
        .order("created_at", { ascending: false })
        .limit(8)
    ]);

    const formattedAllotments: MaterialReturn[] = (allotments.data as any[] || [])
      .filter((row: any) => numberValue(row.quantity) > 0)
      .map((row: any) => ({
        id: row.id,
        material_name: row.inventory?.item_name || row.product?.name || "Material",
        quantity: numberValue(row.quantity),
        technician_name: row.technician?.name || "Unassigned",
        job_id: row.job?.id,
        job_code: row.job?.job_code,
        created_at: row.allotted_at || new Date().toISOString(),
        source: "material_allotments",
      }));

    const formattedJobMats: MaterialReturn[] = (fallback.data as any[] || [])
      .filter((row: any) => {
        const jobStatus = row.jobs?.status;
        if (jobStatus === "Completed" || jobStatus === "Delivered" || jobStatus === "Cancelled") {
          return false;
        }
        if (
          row.status === "used" ||
          row.status === "returned" ||
          row.checkout_status === "confirmed" ||
          row.usage_confirmed_at != null
        ) {
          return false;
        }
        return numberValue(row.quantity) > 0;
      })
      .map((row: any) => ({
        id: row.id,
        material_name: row.material_name,
        quantity: numberValue(row.quantity),
        technician_name: row.technicians?.name || "Unassigned",
        job_id: row.job_id,
        job_code: row.jobs?.job_code,
        created_at: row.created_at,
        source: "job_materials",
      }));

    // Combine both sources, newest first, max 8 items
    const combined = [...formattedAllotments, ...formattedJobMats]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 8);

    return combined;
  }, []);

  const fetchDashboardData = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);

      const todayIstStr = getAttendanceDateIST();
      const todayRange = getISTDateRangeUTC(todayIstStr, todayIstStr);
      const pendingStatusValues = getInvoiceStatusFilterValues("unpaid", {
        includePartialInUnpaid: true,
      }) || ["unpaid", "Unpaid", "pending", "Pending", "partial", "Partial"];

      const currentMonthRange = getISTMonthRangeUTC(getCurrentMonth());
      const paymentsBaseQuery = supabase
        .from("payments")
        .select("id, type, amount, description, created_at")
        .in("type", ["materials_purchase", "daily_expenditure", "office_development", "staff_salary"])
        .order("created_at", { ascending: false });
      const paymentsQuery =
        currentMonthRange.isValid && currentMonthRange.startUtcIso && currentMonthRange.endExclusiveUtcIso
          ? paymentsBaseQuery
            .gte("created_at", currentMonthRange.startUtcIso)
            .lt("created_at", currentMonthRange.endExclusiveUtcIso)
          : paymentsBaseQuery.limit(250);

      const jobsTodayQuery = todayRange.isValid && todayRange.startUtcIso && todayRange.endUtcIso
        ? supabase
          .from("jobs")
          .select("id", { count: "exact", head: true })
          .gte("created_at", todayRange.startUtcIso)
          .lte("created_at", todayRange.endUtcIso)
        : Promise.resolve({ count: null, error: null });

      const openJobsTodayQuery = todayRange.isValid && todayRange.startUtcIso && todayRange.endUtcIso
        ? supabase
          .from("jobs")
          .select("id", { count: "exact", head: true })
          .in("status", [...OPEN_JOB_STATUSES])
          .gte("created_at", todayRange.startUtcIso)
          .lte("created_at", todayRange.endUtcIso)
        : Promise.resolve({ count: null, error: null });

      const [
        jobsRes,
        jobCountsRes,
        jobsTodayRes,
        openJobsTodayRes,
        openWorkloadJobsRes,
        techRes,
        invoicesRes,
        pendingInvoicesRes,
        paymentsRes,
        inventoryRes,
        materialReturns,
      ] = await Promise.all([
        supabase
          .from("jobs")
          .select("*, technician:users!jobs_technician_id_fkey(name), job_technicians(technician_id, removed_at, technician:users!job_technicians_technician_id_fkey(name))")
          .order("created_at", { ascending: false })
          .limit(250),
        supabase.rpc("get_job_status_counts"),
        jobsTodayQuery,
        openJobsTodayQuery,
        supabase
          .from("jobs")
          .select("id, status, technician_id, job_technicians(technician_id, removed_at)")
          .in("status", [...OPEN_JOB_STATUSES]),
        supabase
          .from("users")
          .select("id, name, is_active")
          .eq("role", "technician")
          .order("name", { ascending: true }),
        supabase
          .from("invoices")
          .select("id, invoice_code, customer_name, status, grand_total, amount_paid, created_at, paid_at")
          .not("status", "in", POSTGREST_NON_COLLECTIBLE_INVOICE_STATUS_LIST)
          .order("created_at", { ascending: false })
          .limit(250),
        supabase
          .from("invoices")
          .select("id, invoice_code, customer_name, status, grand_total, amount_paid, created_at, paid_at")
          .in("status", pendingStatusValues)
          .order("created_at", { ascending: false }),
        paymentsQuery,
        supabase
          .from("inventory_stock_view")
          .select("id, name, sku, unit, quantity, low_stock_threshold")
          .eq("needs_reorder", true)
          .order("quantity", { ascending: true })
          .limit(80),
        fetchMaterialReturns(),
      ]);

      const blockingError = jobsRes.error || techRes.error;
      if (blockingError) throw blockingError;

      const recentJobsList = (jobsRes.data || []) as Job[];
      const serverJobCounts = jobCountsRes.error
        ? parseServerJobStatusCounts(null, recentJobsList)
        : parseServerJobStatusCounts(jobCountsRes.data, recentJobsList);

      // Merge recent invoices with the complete untruncated pending/unpaid invoice set
      const invoiceById = new Map<string, InvoiceRow>();
      for (const inv of (invoicesRes.data || []) as InvoiceRow[]) {
        invoiceById.set(inv.id, inv);
      }
      for (const inv of (pendingInvoicesRes.data || []) as InvoiceRow[]) {
        invoiceById.set(inv.id, inv);
      }
      const mergedInvoices = Array.from(invoiceById.values()).sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );

      const inventoryAlerts = ((inventoryRes.data || []) as any[])
        .map((item) => ({
          id: item.id,
          name: item.name || "Unknown item",
          sku: item.sku,
          unit: item.unit,
          quantity: numberValue(item.quantity),
          threshold: numberValue(item.low_stock_threshold),
        }));

      setData({
        jobs: recentJobsList,
        serverJobCounts,
        jobsTodayCount: typeof jobsTodayRes.count === "number" ? jobsTodayRes.count : null,
        openJobsTodayCount: typeof openJobsTodayRes.count === "number" ? openJobsTodayRes.count : null,
        openWorkloadJobs: openWorkloadJobsRes.error
          ? (recentJobsList as WorkloadJobInput[])
          : ((openWorkloadJobsRes.data || []) as WorkloadJobInput[]),
        technicians: (techRes.data || []) as Technician[],
        invoices: mergedInvoices,
        payments: paymentsRes.error ? [] : ((paymentsRes.data || []) as PaymentRow[]),
        inventoryAlerts,
        materialReturns,
      });
    } catch (err: any) {
      console.error("Dashboard fetch error:", err);
      const isNetworkError = err?.message?.includes("Failed to fetch") || (typeof navigator !== 'undefined' && !navigator.onLine);
      setError(
        isNetworkError
          ? "Unable to connect to the backend server. Please check your internet connection and refresh."
          : (err.message || "Failed to load dashboard data.")
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [fetchMaterialReturns]);

  useEffect(() => {
    fetchDashboardData();

    const onFocus = () => fetchDashboardData(true);
    window.addEventListener("focus", onFocus);
    const interval = window.setInterval(() => fetchDashboardData(true), 60000);

    let timeoutId: number;
    const debouncedFetch = () => {
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(() => fetchDashboardData(true), 1500);
    };

    const channel = supabase
      .channel(`admin-operations-overview-${Date.now()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "jobs" }, debouncedFetch)
      .on("postgres_changes", { event: "*", schema: "public", table: "invoices" }, debouncedFetch)
      .on("postgres_changes", { event: "*", schema: "public", table: "inventory" }, debouncedFetch)
      .on("postgres_changes", { event: "*", schema: "public", table: "products" }, debouncedFetch)
      .on("postgres_changes", { event: "*", schema: "public", table: "payments" }, debouncedFetch)
      .subscribe();

    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [fetchDashboardData]);

  const derived = useMemo(() => {
    const empty = {
      totalJobs: 0,
      jobsToday: 0,
      openJobs: 0,
      openJobsToday: 0,
      receivedJobs: 0,
      inProgress: 0,
      waitingParts: 0,
      pausedOtherJobs: 0,
      readyPickup: 0,
      unpaidReady: 0,
      todaySales: 0,
      todayTransactions: 0,
      todayExpenses: 0,
      todayNet: 0,
      monthRevenue: 0,
      monthExpenses: 0,
      monthNet: 0,
      pendingPayments: 0,
      pipeline: [] as Array<{ status: string; count: number }>,
      technicianWorkload: [] as TechnicianWorkloadEntry<Technician>[],
      actionItems: [] as ActionItem[],
      trend: [] as Array<{ date: string; revenue: number }>,
      activity: [] as Array<{ id: string; label: string; detail: string; time: string; href: string }>,
    };
    if (!data) return empty;

    const jobKpis = computeOverviewJobKpis({
      serverCounts: data.serverJobCounts,
      jobsTodayCount: data.jobsTodayCount,
      openJobsTodayCount: data.openJobsTodayCount,
      recentJobs: data.jobs,
      isSameDay: sameDay,
    });

    const invoiceKpis = computeOverviewInvoiceKpis(data.invoices);
    const { paidInvoices, pendingInvoiceRows, unpaidCount, pendingPaymentsTotal, invoiceBalance } = invoiceKpis;

    const todayInvoices = paidInvoices.filter((invoice) => sameDay(invoice.paid_at || invoice.created_at));
    const monthInvoices = paidInvoices.filter((invoice) => isCurrentMonth(invoice.paid_at || invoice.created_at));
    const todayExpensesRows = data.payments.filter((payment) => sameDay(payment.created_at));
    const monthExpensesRows = data.payments.filter((payment) => isCurrentMonth(payment.created_at));
    const todaySales = todayInvoices.reduce((sum, invoice) => sum + numberValue(invoice.grand_total), 0);
    const todayExpenses = todayExpensesRows.reduce((sum, payment) => sum + numberValue(payment.amount), 0);
    const monthRevenue = monthInvoices.reduce((sum, invoice) => sum + numberValue(invoice.grand_total), 0);
    const monthExpenses = monthExpensesRows.reduce((sum, payment) => sum + numberValue(payment.amount), 0);
    const pendingPayments = pendingPaymentsTotal;

    const pipeline = jobKpis.pipeline;

    const technicianWorkload = computeTechnicianWorkloads(
      data.technicians,
      data.openWorkloadJobs,
    );

    const waitingJobs = data.jobs.filter((job) => job.status === "Waiting for Materials").slice(0, 4);
    const pendingInvoices = pendingInvoiceRows.slice(0, 3);
    const criticalStock = data.inventoryAlerts.filter((item) => item.quantity <= 0).slice(0, 3);
    const lowStock = data.inventoryAlerts.filter((item) => item.quantity > 0).slice(0, 3);

    const actionItems: ActionItem[] = [
      ...waitingJobs.map((job) => ({
        id: `waiting-${job.id}`,
        label: `${job.job_code} waiting for materials`,
        detail: `${job.customer_name} · ${job.device_type || (job as any).device_type_id || 'Device'}`,
        href: `/jobs/${job.id}`,
        tone: "warning" as const,
      })),
      ...data.materialReturns.slice(0, 3).map((material) => ({
        id: `material-${material.id}`,
        label: `${material.material_name} awaiting return`,
        detail: `${material.quantity} unit(s) · ${material.technician_name}`,
        href: `/materials?status=allotted&search=${encodeURIComponent(material.job_code || material.material_name)}`,
        tone: "info" as const,
      })),
      ...pendingInvoices.map((invoice) => ({
        id: `invoice-${invoice.id}`,
        label: `${formatInvoiceCode(invoice.invoice_code, invoice.created_at)} payment pending`,
        detail: `${invoice.customer_name} · Due ${formatCurrency(invoiceBalance(invoice))}`,
        href: `/sales/${invoice.id}`,
        tone: "critical" as const,
      })),
      ...criticalStock.map((item) => ({
        id: `critical-${item.id}`,
        label: `${item.name} is out of stock`,
        detail: `Current ${item.quantity} · Min ${item.threshold}`,
        href: `/inventory?stock=out&search=${encodeURIComponent(item.sku || item.name)}`,
        tone: "critical" as const,
      })),
      ...lowStock.map((item) => ({
        id: `low-${item.id}`,
        label: `${item.name} is low`,
        detail: `Current ${item.quantity} · Min ${item.threshold}`,
        href: `/inventory?stock=low&search=${encodeURIComponent(item.sku || item.name)}`,
        tone: "warning" as const,
      })),
    ].slice(0, 10);

    const { dateKeys } = getISTLastNDaysWindow(7);
    const revenueByDay = new Map<string, number>();
    for (const invoice of paidInvoices) {
      const key = getISTDateKey(invoice.created_at);
      if (!key) continue;
      revenueByDay.set(key, (revenueByDay.get(key) || 0) + numberValue(invoice.grand_total));
    }
    const trend = dateKeys.map((key) => ({
      date: new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "Asia/Kolkata",
      }).format(new Date(`${key}T00:00:00.000+05:30`)),
      revenue: revenueByDay.get(key) || 0,
    }));

    const activity = [
      ...data.jobs.slice(0, 6).map((job) => ({
        id: `job-${job.id}`,
        label: `${job.job_code} · ${job.status}`,
        detail: `${job.customer_name} job updated`,
        time: job.completed_at || job.created_at,
        href: `/jobs/${job.id}`,
      })),
      ...data.invoices.slice(0, 5).map((invoice) => ({
        id: `invoice-${invoice.id}`,
        label: `${formatInvoiceCode(invoice.invoice_code, invoice.created_at)} · ${invoice.status}`,
        detail: `${formatCurrency(numberValue(invoice.grand_total))} invoice`,
        time: invoice.paid_at || invoice.created_at,
        href: `/sales/${invoice.id}`,
      })),
      ...data.materialReturns.slice(0, 4).map((material) => ({
        id: `mat-${material.id}`,
        label: `${material.material_name} allotted`,
        detail: `${material.technician_name} · ${material.job_code || "No job"}`,
        time: material.created_at,
        href: `/materials?status=allotted&search=${encodeURIComponent(material.job_code || material.material_name)}`,
      })),
    ].sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime()).slice(0, 8);

    return {
      totalJobs: jobKpis.totalJobs,
      jobsToday: jobKpis.jobsToday,
      openJobs: jobKpis.openJobs,
      openJobsToday: jobKpis.openJobsToday,
      receivedJobs: jobKpis.receivedJobs,
      inProgress: jobKpis.inProgress,
      waitingParts: jobKpis.waitingParts,
      pausedOtherJobs: jobKpis.pausedOtherJobs,
      readyPickup: jobKpis.readyPickup,
      unpaidReady: unpaidCount,
      todaySales,
      todayTransactions: todayInvoices.length,
      todayExpenses,
      todayNet: todaySales - todayExpenses,
      monthRevenue,
      monthExpenses,
      monthNet: monthRevenue - monthExpenses,
      pendingPayments,
      pipeline,
      technicianWorkload,
      actionItems,
      trend,
      activity,
    };
  }, [data]);

  const filteredRecentJobs = useMemo(() => {
    if (!data) return [];
    const query = debouncedRecentSearch.trim().toLowerCase();
    return data.jobs
      .filter((job) => recentStatus === "All" || job.status === recentStatus)
      .filter(
        (job) =>
          recentTechnician === "All" ||
          job.technician_id === recentTechnician ||
          (job.job_technicians || []).some(
            (jt) => jt.technician_id === recentTechnician && !jt.removed_at
          )
      )
      .filter((job) => {
        if (!query) return true;
        return (
          job.job_code.toLowerCase().includes(query) ||
          job.customer_name.toLowerCase().includes(query) ||
          matchesPhoneSearch(job.customer_contact, query) ||
          (job.serial_number || '').toLowerCase().includes(query) ||
          (job.device_type || (job as any).device_type_id || '').toLowerCase().includes(query)
        );
      })
      .slice(0, 10);
  }, [data, debouncedRecentSearch, recentStatus, recentTechnician]);

  const handleReturnMaterial = async (material: MaterialReturn) => {
    if (material.source !== "material_allotments") {
      showToast("Open Allotted Materials to reconcile this legacy material entry.", "info");
      router.push("/materials");
      return;
    }

    try {
      setReturningId(material.id);
      const currentUserId = profile?.id || sessionUser?.id || null;
      const { error: returnError } = await supabase.rpc("return_allocated_material", {
        p_allotment_id: material.id,
        p_user_id: currentUserId,
      });
      if (returnError) throw returnError;
      showToast("Material returned to inventory.", "success");
      fetchDashboardData(true);
    } catch (err: any) {
      showToast(err.message || "Failed to return material.", "error");
    } finally {
      setReturningId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-5 max-w-7xl mx-auto w-full">
        <div className="h-24 rounded-lg bg-admin-bg-surface border border-admin-border skeleton-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="h-28 rounded-lg bg-admin-bg-surface border border-admin-border skeleton-pulse" />
          <div className="h-28 rounded-lg bg-admin-bg-surface border border-admin-border skeleton-pulse" />
          <div className="h-28 rounded-lg bg-admin-bg-surface border border-admin-border skeleton-pulse" />
          <div className="h-28 rounded-lg bg-admin-bg-surface border border-admin-border skeleton-pulse" />
        </div>
        <TableSkeleton />
      </div>
    );
  }

  if (error || !data) {
    return <ErrorState message={error || "Failed to load dashboard data."} onRetry={() => fetchDashboardData()} />;
  }

  const todayLabel = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date());

  const getTechLabel = (job: Job) => {
    const techNames = [
      job.technician?.name,
      ...(job.job_technicians || [])
        .filter((jt) => !jt.removed_at)
        .map((jt: { technician?: { name?: string | null } | null }) => jt.technician?.name),
    ].filter((v): v is string => Boolean(v));
    const uniqueNames = Array.from(new Set(techNames));
    return uniqueNames.length > 0 ? uniqueNames.join(', ') : 'Unassigned';
  };

  const recentJobColumns: DataTableColumn<Job>[] = [
    {
      key: 'job_code',
      header: 'Job',
      width: 'w-[16%]',
      cell: (job) => (
        <div className="min-w-0">
          <div className="font-mono font-semibold text-xs text-admin-text-primary truncate">{job.job_code}</div>
          <div className="text-[11px] text-admin-text-muted truncate">{new Date(job.created_at).toLocaleDateString()}</div>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      width: 'w-[24%]',
      cell: (job) => (
        <div className="min-w-0">
          <div className="font-medium text-admin-text-primary truncate" title={job.customer_name}>{job.customer_name}</div>
          <div className="text-xs text-admin-text-muted truncate">{job.customer_contact}</div>
        </div>
      ),
    },
    {
      key: 'device',
      header: 'Device',
      width: 'w-[16%]',
      hideBelow: 'lg',
      cell: (job) => {
        const device = job.device_type || (job as { device_type_id?: string | null }).device_type_id || '—';
        return <span className="text-admin-text-secondary block truncate" title={device}>{device}</span>;
      },
    },
    {
      key: 'technician',
      header: 'Technician',
      width: 'w-[20%]',
      cell: (job) => {
        const label = getTechLabel(job);
        return <span className="text-admin-text-secondary text-xs block truncate" title={label}>{label}</span>;
      },
    },
    {
      key: 'status',
      header: 'Status',
      width: 'w-[14%]',
      cell: (job) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={job.status} />
          <div className="xl:hidden"><PriorityBadge priority={job.priority} /></div>
        </div>
      ),
    },
    {
      key: 'priority',
      header: 'Priority',
      width: 'w-[10%]',
      hideBelow: 'xl',
      cell: (job) => <PriorityBadge priority={job.priority} />,
    },
  ];

  return (
    <div className="space-y-5 w-full max-w-full min-w-0">
      <section className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-bold text-admin-text-primary tracking-tight">Overview</h1>
            <span className="text-sm text-admin-text-muted">{todayLabel}</span>
            {refreshing && <Badge variant="neutral">Refreshing</Badge>}
          </div>
          <p className="text-sm text-admin-text-secondary mt-1 tabular-nums">
            {derived.actionItems.length} items require attention · {data.technicians.filter((t) => t.is_active).length} technicians active · {formatCurrency(derived.todaySales)} sales today
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button size="sm" leftIcon={<PlusCircle size={15} />} onClick={() => router.push("/jobs/new")}>Create Job</Button>
          <Button size="sm" variant="outline" leftIcon={<ShoppingCart size={15} />} onClick={() => router.push("/sales/new")}>Create Sale</Button>
          <Button size="sm" variant="outline" leftIcon={<Boxes size={15} />} onClick={() => router.push("/materials")}>Receive Material</Button>
          <Button size="sm" variant="ghost" leftIcon={<RefreshCw size={15} />} isLoading={refreshing} onClick={() => fetchDashboardData(true)}>Refresh</Button>
        </div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard title="Open Jobs" value={derived.openJobs} detail={`+${derived.jobsToday} today`} href="/jobs?status=active" icon={<Briefcase size={18} />} />
        <KpiCard
          title="In Progress"
          value={derived.inProgress}
          detail={
            derived.pausedOtherJobs > 0
              ? `${derived.waitingParts} waiting · ${derived.pausedOtherJobs} paused · ${derived.receivedJobs} queued`
              : `${derived.waitingParts} waiting parts · ${derived.receivedJobs} queued`
          }
          href={statusQuery("In Progress")}
          icon={<Wrench size={18} />}
        />
        <KpiCard title="Ready for Pickup" value={derived.readyPickup} detail={`${derived.unpaidReady} unpaid invoice(s)`} href={statusQuery("Completed")} icon={<CheckCircle2 size={18} />} />
        <KpiCard title="Today's Sales" value={formatCurrency(derived.todaySales)} detail={`${derived.todayTransactions} transactions`} href="/sales?status=paid" icon={<IndianRupee size={18} />} />
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <Card noAccentLine>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Action Required</CardTitle>
            <Badge variant={derived.actionItems.length ? "warning" : "success"} className="tabular-nums">{derived.actionItems.length}</Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            {derived.actionItems.length === 0 ? (
              <EmptyState asCard={false} icon={<CheckCircle2 size={34} />} heading="No urgent action" subtext="Jobs, payments, materials, and stock are currently clear." />
            ) : (
              derived.actionItems.map((item) => (
                <Link key={item.id} href={item.href} className="flex items-start justify-between gap-3 rounded-lg border border-admin-border bg-admin-bg-surface p-3 hover:bg-admin-bg-subtle transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className={cn("mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border", item.tone === "critical" ? "bg-admin-urgent-bg text-admin-urgent-fg border-admin-urgent-border" : item.tone === "warning" ? "bg-admin-waiting-bg text-admin-waiting-text border-admin-waiting-border" : "bg-admin-progress-bg text-admin-progress-text border-admin-progress-border")}>
                      <AlertTriangle size={16} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-admin-text-primary truncate">{item.label}</span>
                      <span className="block text-xs text-admin-text-secondary truncate">{item.detail}</span>
                    </span>
                  </div>
                  <ArrowRight size={16} className="text-admin-text-muted shrink-0 mt-2" />
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card noAccentLine>
          <CardHeader>
            <CardTitle>Job Pipeline</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {derived.pipeline.map((stage) => {
              const total = Math.max(derived.totalJobs, 1);
              const width = Math.max(4, (stage.count / total) * 100);
              return (
                <Link key={stage.status} href={statusQuery(stage.status)} className="block rounded-lg border border-admin-border p-3 hover:bg-admin-bg-subtle transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent">
                  <div className="flex items-center justify-between gap-3">
                    <StatusBadge status={stage.status} />
                    <span className="text-lg font-bold text-admin-text-primary tabular-nums">{stage.count}</span>
                  </div>
                  <div className="mt-3 h-2 rounded-full bg-admin-bg-subtle overflow-hidden">
                    <div className="h-full rounded-full bg-admin-accent transition-all" style={{ width: `${width}%` }} />
                  </div>
                </Link>
              );
            })}
          </CardContent>
        </Card>
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <Card noAccentLine>
          <CardHeader>
            <CardTitle>Technician Workload</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {derived.technicianWorkload.length === 0 ? (
              <EmptyState asCard={false} icon={<UserCheck size={34} />} heading="No technicians found" subtext="Active technician records will appear here." />
            ) : (
              derived.technicianWorkload.slice(0, 8).map(({ technician, breakdown, workload }) => {
                const barColorClass = WORKLOAD_BAR_COLOR[workload.level];
                return (
                  <Link key={technician.id} href={technicianQuery(technician.id)} className="block rounded-lg border border-admin-border p-3 hover:bg-admin-bg-subtle transition-colors">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-admin-text-primary">{technician.name}</p>
                        <p className="text-xs text-admin-text-muted">
                          {Object.entries(breakdown).map(([status, count]) => `${count} ${status.toLowerCase()}`).join(", ") || "No active jobs"}
                        </p>
                      </div>
                      <Badge variant={workload.badgeVariant} dot>{workload.label}</Badge>
                    </div>
                    <div className={cn("mt-3 h-2 rounded-full overflow-hidden", workload.level === "idle" ? "bg-admin-progress-bg" : "bg-admin-bg-subtle")}>
                      <div className={cn("h-full rounded-full transition-all", barColorClass)} style={{ width: `${workload.barPercent}%` }} />
                    </div>
                  </Link>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card noAccentLine>
          <CardHeader>
            <CardTitle>Business Snapshot</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3">
              <MoneyCell label="Today Sales" value={derived.todaySales} />
              <MoneyCell label="Today Expenses" value={derived.todayExpenses} danger />
              <MoneyCell label="Today Net" value={derived.todayNet} highlight={derived.todayNet >= 0} />
              <MoneyCell label="Pending Payments" value={derived.pendingPayments} warning />
              <MoneyCell label="Month Revenue" value={derived.monthRevenue} />
              <MoneyCell label="Month Expenses" value={derived.monthExpenses} danger />
              <MoneyCell label="Month Net" value={derived.monthNet} highlight={derived.monthNet >= 0} />
              <Link href="/expenditure" className="rounded-lg border border-admin-border p-3 flex items-center text-sm font-semibold text-admin-accent-text hover:bg-admin-bg-subtle transition-colors">Open Expenditure</Link>
            </div>
            <div className="mt-4 h-[220px]">
              <RevenueChart data={derived.trend} />
            </div>
          </CardContent>
        </Card>
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-3 gap-5 min-w-0">
        <Card noAccentLine className="xl:col-span-2 min-w-0">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Material & Inventory Alerts</CardTitle>
            <Link href="/inventory" className="text-sm font-semibold text-admin-accent-text hover:underline">Open Inventory</Link>
          </CardHeader>
          <CardContent className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <StockPanel title="Critical Stock" items={data.inventoryAlerts.filter((item) => item.quantity <= 0)} empty="No critical stock outs." />
            <StockPanel title="Low Stock" items={data.inventoryAlerts.filter((item) => item.quantity > 0)} empty="No low-stock items." />
          </CardContent>
        </Card>

        <Card noAccentLine>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Awaiting Return</CardTitle>
            <Badge variant="accent">{data.materialReturns.length}</Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.materialReturns.length === 0 ? (
              <EmptyState asCard={false} icon={<Package size={34} />} heading="Nothing to return" subtext="All allotted materials are reconciled." />
            ) : (
              data.materialReturns.slice(0, 5).map((material) => (
                <div key={material.id} className="rounded-lg border border-admin-border p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-admin-text-primary truncate">{material.material_name}</p>
                      <p className="text-xs text-admin-text-muted truncate">{material.quantity} unit(s) · {material.technician_name} · {material.job_code || "No job"}</p>
                    </div>
                    <Button size="sm" variant="outline" isLoading={returningId === material.id} onClick={() => handleReturnMaterial(material)}>
                      Mark returned
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </section>

      <Card noAccentLine className="min-w-0 w-full">
        <CardHeader className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <CardTitle>Recent Jobs</CardTitle>
          <div className="flex flex-wrap gap-2.5 w-full lg:w-auto min-w-0">
            <div className="relative w-full sm:w-64 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-admin-text-muted" size={16} />
              <Input placeholder="Search jobs, customers, serials..." value={recentSearch} onChange={(event) => setRecentSearch(event.target.value)} className="pl-9 h-10 w-full" />
            </div>
            <Select value={recentStatus} onChange={(event) => setRecentStatus(event.target.value)} className="h-10 w-full sm:w-44">
              <option value="All">All Statuses</option>
              {JOB_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
            </Select>
            <Select value={recentTechnician} onChange={(event) => setRecentTechnician(event.target.value)} className="h-10 w-full sm:w-44">
              <option value="All">All Technicians</option>
              {data.technicians.map((technician) => <option key={technician.id} value={technician.id}>{technician.name}</option>)}
            </Select>
          </div>
        </CardHeader>
        <DataTable
          data={filteredRecentJobs}
          columns={recentJobColumns}
          keyExtractor={(job) => job.id}
          onRowClick={(job) => router.push(`/jobs/${job.id}`)}
          className="border-0 rounded-none shadow-none"
          emptyState={
            <p className="py-4 text-sm text-center text-admin-text-muted">
              No recent jobs match the current filters.
            </p>
          }
          renderMobileCard={(job) => (
            <div className="space-y-1.5 min-w-0">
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
                <span className="text-[11px] text-admin-text-muted shrink-0">{new Date(job.created_at).toLocaleDateString()}</span>
              </div>
              <p className="text-xs text-admin-text-secondary truncate">
                Tech: {getTechLabel(job)} · {job.device_type || (job as { device_type_id?: string | null }).device_type_id || '—'}
              </p>
            </div>
          )}
        />
      </Card>

      <TechnicianPerformanceSection compact />

      <Card noAccentLine>
        <CardHeader>
          <CardTitle>Recent Activity</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {derived.activity.length === 0 ? (
            <EmptyState asCard={false} icon={<Clock3 size={34} />} heading="No activity yet" subtext="Recent jobs, invoices, and material movements will appear here." />
          ) : (
            derived.activity.map((item) => (
              <Link key={item.id} href={item.href} className="flex items-center justify-between gap-3 rounded-lg border border-admin-border p-3 hover:bg-admin-bg-subtle transition-colors">
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-admin-text-primary truncate">{item.label}</span>
                  <span className="block text-xs text-admin-text-muted truncate">{item.detail}</span>
                </span>
                <span className="text-xs text-admin-text-muted shrink-0">{new Date(item.time).toLocaleDateString()}</span>
              </Link>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function KpiCard({ title, value, detail, href, icon }: { title: string; value: string | number; detail: string; href: string; icon: React.ReactNode }) {
  return (
    <Link href={href} className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent">
      <Card noAccentLine className="p-4 hover:bg-admin-bg-subtle transition-colors">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-admin-text-secondary">{title}</p>
            <p className="mt-2 text-2xl font-bold text-admin-text-primary tabular-nums">{value}</p>
            <p className="mt-1 text-sm text-admin-text-secondary tabular-nums">{detail}</p>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-admin-bg-subtle border border-admin-border text-admin-text-secondary">
            {icon}
          </span>
        </div>
      </Card>
    </Link>
  );
}

function MoneyCell({ label, value, danger, warning, highlight }: { label: string; value: number; danger?: boolean; warning?: boolean; highlight?: boolean }) {
  return (
    <div className="rounded-lg border border-admin-border bg-admin-bg-surface p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-admin-text-secondary">{label}</p>
      <p className={cn("mt-1 text-base font-bold tabular-nums", danger ? "text-admin-urgent-fg" : warning ? "text-admin-waiting-text" : highlight ? "text-admin-completed-text" : "text-admin-text-primary")}>
        {formatCurrency(value)}
      </p>
    </div>
  );
}

function StockPanel({ title, items, empty }: { title: string; items: InventoryAlert[]; empty: string }) {
  return (
    <div className="rounded-lg border border-admin-border">
      <div className="flex items-center justify-between border-b border-admin-border px-3 py-2">
        <p className="text-sm font-semibold text-admin-text-primary">{title}</p>
        <Badge variant={items.length ? "warning" : "success"} className="tabular-nums">{items.length}</Badge>
      </div>
      <div className="divide-y divide-admin-border">
        {items.length === 0 ? (
          <p className="p-4 text-sm text-admin-text-secondary">{empty}</p>
        ) : (
          items.slice(0, 6).map((item) => (
            <Link key={item.id} href={`/inventory?stock=${item.quantity <= 0 ? 'out' : 'low'}&search=${encodeURIComponent(item.sku || item.name)}`} className="flex items-center justify-between gap-3 p-3 hover:bg-admin-bg-subtle transition-colors">
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-admin-text-primary truncate">{item.name}</span>
                <span className="block text-xs text-admin-text-secondary truncate">{item.sku || item.unit || "Stock item"}</span>
              </span>
              <span className="text-right text-sm font-bold text-admin-text-primary tabular-nums shrink-0">
                {item.quantity}
                <span className="text-admin-text-muted font-medium"> / {item.threshold}</span>
              </span>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
