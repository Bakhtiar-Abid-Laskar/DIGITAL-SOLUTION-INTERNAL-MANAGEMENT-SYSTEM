import {
  Job,
  OPEN_JOB_STATUSES,
  isInvoiceExcludedFromTotals,
  normalizeInvoiceStatus,
} from '@repairshop/shared';

export const OVERVIEW_PIPELINE_STATUSES = [
  'Received',
  'In Progress',
  'Waiting for Materials',
  'Delay for Customer Response',
  'Other',
  'Completed',
] as const;

export interface OverviewInvoiceLite {
  id: string;
  invoice_code: string;
  customer_name: string;
  status: string;
  grand_total: number | string | null;
  amount_paid?: number | string | null;
  created_at: string;
  paid_at?: string | null;
}

export interface ServerJobStatusCounts {
  total: number;
  counts: Record<string, number>;
}

export interface OverviewJobKpis {
  totalJobs: number;
  openJobs: number;
  receivedJobs: number;
  inProgress: number;
  waitingParts: number;
  delayJobs: number;
  otherJobs: number;
  pausedOtherJobs: number;
  readyPickup: number;
  jobsToday: number;
  openJobsToday: number;
  pipeline: Array<{ status: string; count: number }>;
}

export interface OverviewInvoiceKpis<T extends OverviewInvoiceLite> {
  paidInvoices: T[];
  pendingInvoiceRows: T[];
  unpaidCount: number;
  pendingPaymentsTotal: number;
  invoiceBalance: (invoice: T) => number;
}

export function parseServerJobStatusCounts(
  raw: unknown,
  fallbackJobs: readonly Pick<Job, 'status'>[] = [],
): ServerJobStatusCounts {
  if (raw && typeof raw === 'object' && 'counts' in raw) {
    const obj = raw as { total?: unknown; counts?: Record<string, unknown> };
    const counts: Record<string, number> = {};
    if (obj.counts && typeof obj.counts === 'object') {
      for (const [k, v] of Object.entries(obj.counts)) {
        counts[k] = Number(v) || 0;
      }
    }
    const derivedSum = Object.values(counts).reduce((sum, n) => sum + n, 0);
    return {
      total: Number(obj.total) || derivedSum,
      counts,
    };
  }

  const counts: Record<string, number> = {};
  for (const job of fallbackJobs) {
    counts[job.status] = (counts[job.status] || 0) + 1;
  }
  return {
    total: fallbackJobs.length,
    counts,
  };
}

export function computeOverviewJobKpis(params: {
  serverCounts: ServerJobStatusCounts;
  jobsTodayCount: number | null;
  openJobsTodayCount: number | null;
  recentJobs: readonly Pick<Job, 'status' | 'created_at'>[];
  isSameDay: (isoDate: string | null | undefined) => boolean;
}): OverviewJobKpis {
  const { serverCounts, jobsTodayCount, openJobsTodayCount, recentJobs, isSameDay } = params;
  const { counts, total } = serverCounts;

  const receivedJobs = counts['Received'] || 0;
  const inProgress = counts['In Progress'] || 0;
  const waitingParts = counts['Waiting for Materials'] || 0;
  const delayJobs = counts['Delay for Customer Response'] || 0;
  const otherJobs = counts['Other'] || 0;
  const pausedOtherJobs = delayJobs + otherJobs;
  const readyPickup = counts['Completed'] || 0;

  const openJobs = OPEN_JOB_STATUSES.reduce((sum, status) => sum + (counts[status] || 0), 0);

  const fallbackToday = recentJobs.filter((j) => isSameDay(j.created_at)).length;
  const fallbackOpenToday = recentJobs.filter(
    (j) => OPEN_JOB_STATUSES.includes(j.status as (typeof OPEN_JOB_STATUSES)[number]) && isSameDay(j.created_at),
  ).length;

  const jobsToday = typeof jobsTodayCount === 'number' ? jobsTodayCount : fallbackToday;
  const openJobsToday = typeof openJobsTodayCount === 'number' ? openJobsTodayCount : fallbackOpenToday;

  const pipeline = OVERVIEW_PIPELINE_STATUSES.map((status) => ({
    status,
    count: counts[status] || 0,
  })).filter(
    (stage) =>
      stage.status === 'Received' ||
      stage.status === 'In Progress' ||
      stage.status === 'Waiting for Materials' ||
      stage.status === 'Completed' ||
      stage.count > 0,
  );

  return {
    totalJobs: total,
    openJobs,
    receivedJobs,
    inProgress,
    waitingParts,
    delayJobs,
    otherJobs,
    pausedOtherJobs,
    readyPickup,
    jobsToday,
    openJobsToday,
    pipeline,
  };
}

export function computeOverviewInvoiceKpis<T extends OverviewInvoiceLite>(
  invoices: readonly T[],
): OverviewInvoiceKpis<T> {
  const invoiceBalance = (invoice: T) =>
    Math.max(0, Number(invoice.grand_total || 0) - Number(invoice.amount_paid || 0));

  const collectible = invoices.filter(
    (inv) => !isInvoiceExcludedFromTotals(inv.status, { excludeDraft: true }),
  );

  const paidInvoices = collectible.filter((inv) => normalizeInvoiceStatus(inv.status) === 'paid');

  const pendingInvoiceRows = collectible.filter((inv) => {
    const s = normalizeInvoiceStatus(inv.status);
    return (s === 'unpaid' || s === 'partial') && invoiceBalance(inv) > 0;
  });

  const pendingPaymentsTotal = pendingInvoiceRows.reduce((sum, inv) => sum + invoiceBalance(inv), 0);

  return {
    paidInvoices,
    pendingInvoiceRows,
    unpaidCount: pendingInvoiceRows.length,
    pendingPaymentsTotal,
    invoiceBalance,
  };
}
