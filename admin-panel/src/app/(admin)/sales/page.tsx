"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Invoice } from "@/types/sales";
import { exportSalesToCSV } from "@/utils/salesCsv";
import { ActiveFiltersBar, ActiveFilterItem } from "@/components/common/ActiveFiltersBar";
import { FILTER_FIELD_CLASSES } from "@/components/common/SearchFilterBar";
import { PageHeader } from "@/components/common/PageHeader";
import { Card } from "@/components/common/Card";
import { Button } from "@/components/common/Button";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { Badge } from "@/components/common/Badge";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { Pagination } from "@/components/common/Pagination";
import { DataTable, DataTableColumn } from "@/components/common/DataTable";
import { Tabs } from "@/components/common/Tabs";
import { Calendar, Download, PlusCircle, Receipt, Search, X } from "lucide-react";
import {
  useDebounceValue,
  formatCurrency,
  formatInvoiceCode,
  buildInvoiceSearchOrClause,
  buildSafeOrIlikeClause,
  getInvoiceStatusFilterValues,
  getISTDateRangeUTC,
  normalizeInvoiceStatus,
  sanitizeSearchTerm,
} from '@repairshop/shared';
import { formatDate } from "@/utils/formatDate";

function InvoiceStatusBadge({ status }: { status: Invoice["status"] }) {
  const norm = normalizeInvoiceStatus(status);
  const variant =
    norm === "paid"
      ? "success"
      : norm === "cancelled" || norm === "unpaid"
        ? "danger"
        : norm === "partial"
          ? "warning"
          : "neutral";
  return <Badge variant={variant}>{norm.toUpperCase()}</Badge>;
}

function TaxRegimeBadge({ regime }: { regime: string }) {
  if (regime === 'legacy') return <Badge variant="neutral">Legacy</Badge>;
  if (regime === 'inter_state') return <Badge variant="accent">IGST</Badge>;
  return <Badge variant="accent">CGST+SGST</Badge>;
}

export default function SalesPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const [totalCount, setTotalCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get("status") || "all");
  const [paymentFilter, setPaymentFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get("search") || "");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const debouncedSearchQuery = useDebounceValue(searchQuery, 300);
  const requestSeqRef = useRef(0);
  const PAGE_SIZE = 20;

  const fetchTabCounts = useCallback(async () => {
    try {
      const [allRes, paidRes, partialRes, draftRes, unpaidRes, amendedRes, cancelledRes] = await Promise.all([
        supabase.from('invoices').select('id', { count: 'exact', head: true }),
        supabase.from('invoices').select('id', { count: 'exact', head: true }).in('status', getInvoiceStatusFilterValues('paid')!),
        supabase.from('invoices').select('id', { count: 'exact', head: true }).in('status', getInvoiceStatusFilterValues('partial')!),
        supabase.from('invoices').select('id', { count: 'exact', head: true }).in('status', getInvoiceStatusFilterValues('draft')!),
        supabase.from('invoices').select('id', { count: 'exact', head: true }).in('status', getInvoiceStatusFilterValues('unpaid')!),
        supabase.from('invoices').select('id', { count: 'exact', head: true }).in('status', getInvoiceStatusFilterValues('amended')!),
        supabase.from('invoices').select('id', { count: 'exact', head: true }).in('status', getInvoiceStatusFilterValues('cancelled')!),
      ]);

      setStatusCounts({
        paid: paidRes.count ?? 0,
        partial: partialRes.count ?? 0,
        draft: draftRes.count ?? 0,
        unpaid: unpaidRes.count ?? 0,
        amended: amendedRes.count ?? 0,
        cancelled: cancelledRes.count ?? 0,
      });
      setTotalCount(allRes.count ?? 0);
    } catch (err) {
      console.error('Error fetching invoice tab counts:', err);
    }
  }, []);

  const executeFilteredInvoicesQuery = useCallback(async (opts: { from?: number; to?: number; limit?: number }) => {
    const dateRange = getISTDateRangeUTC(dateFrom, dateTo);
    if (!dateRange.isValid) {
      throw new Error(dateRange.error || 'Invalid date range.');
    }

    const cleanSearch = sanitizeSearchTerm(debouncedSearchQuery);
    let matchedSaleIds: string[] = [];
    if (cleanSearch) {
      const itemOr = buildSafeOrIlikeClause(['serial_number', 'item_name'], cleanSearch);
      if (itemOr) {
        const { data: itemMatches } = await supabase
          .from("invoice_items")
          .select("invoice_id")
          .or(itemOr);
        if (itemMatches && itemMatches.length > 0) {
          matchedSaleIds = Array.from(new Set(itemMatches.map(i => i.invoice_id).filter(Boolean)));
        }
      }
    }

    let query = supabase
      .from("invoices")
      .select("*, created_by_user:users(name)", { count: "exact" })
      .order("created_at", { ascending: false });

    const statusValues = getInvoiceStatusFilterValues(statusFilter);
    if (statusValues) query = query.in("status", statusValues);
    if (paymentFilter !== "All") query = query.eq("payment_method", paymentFilter);
    if (dateRange.startUtcIso) query = query.gte("created_at", dateRange.startUtcIso);
    if (dateRange.endUtcIso) query = query.lte("created_at", dateRange.endUtcIso);

    const orString = buildInvoiceSearchOrClause(cleanSearch, {
      textColumns: ['customer_name', 'customer_email', 'customer_gstin', 'notes'],
      phoneColumns: ['customer_contact'],
      matchedInvoiceIds: matchedSaleIds,
    });
    if (orString) {
      query = query.or(orString);
    }

    if (typeof opts.from === 'number' && typeof opts.to === 'number') {
      query = query.range(opts.from, opts.to);
    } else if (typeof opts.limit === 'number') {
      query = query.limit(opts.limit);
    }

    const { data, error: queryError, count } = await query;
    if (queryError) throw queryError;
    return { data: data || [], count };
  }, [statusFilter, paymentFilter, debouncedSearchQuery, dateFrom, dateTo]);

  const fetchInvoices = useCallback(async (cancelled = false) => {
    const reqId = ++requestSeqRef.current;
    try {
      if (!cancelled) {
        setLoading(true);
        setError(null);
      }

      const from = (currentPage - 1) * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      const { data, count } = await executeFilteredInvoicesQuery({ from, to });

      if (cancelled || reqId !== requestSeqRef.current) return;
      setInvoices(data as Invoice[]);
      if (typeof count === 'number') setTotalPages(Math.ceil(count / PAGE_SIZE) || 1);
    } catch (err: unknown) {
      if (cancelled || reqId !== requestSeqRef.current) return;
      console.error(err);
      setInvoices([]);
      setTotalPages(1);
      setError(err instanceof Error ? err.message : "Failed to fetch invoices.");
    } finally {
      if (!cancelled && reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [executeFilteredInvoicesQuery, currentPage]);

  useEffect(() => {
    fetchTabCounts();
  }, [fetchTabCounts]);

  useEffect(() => {
    setStatusFilter(searchParams.get("status") || "all");
    setSearchQuery(searchParams.get("search") || "");
    setCurrentPage(1);
  }, [searchParams]);

  useEffect(() => {
    let cancelled = false;
    fetchInvoices(cancelled);

    const channel = supabase.channel("admin-invoices-changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "invoices" }, () => {
        fetchInvoices(true);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "invoice_payments" }, () => {
        fetchInvoices();
        fetchTabCounts();
      })
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [fetchInvoices, fetchTabCounts]);

  const handleStatusChange = (val: string) => {
    setStatusFilter(val);
    setCurrentPage(1);
  };

  const handlePaymentChange = (val: string) => {
    setPaymentFilter(val);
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
    setSearchQuery("");
    setDateFrom("");
    setDateTo("");
    setPaymentFilter("All");
    setStatusFilter("all");
    setCurrentPage(1);
    if (searchParams.toString()) {
      router.replace('/sales');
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
    if (paymentFilter !== 'All') {
      list.push({
        id: 'payment',
        label: 'Method',
        value: paymentFilter,
        onRemove: () => handlePaymentChange('All'),
      });
    }
    if (statusFilter !== 'all') {
      list.push({
        id: 'status',
        label: 'Status',
        value: statusFilter.toUpperCase(),
        onRemove: () => handleStatusChange('all'),
      });
    }
    return list;
  }, [searchQuery, dateFrom, dateTo, paymentFilter, statusFilter]);

  const [exportingAll, setExportingAll] = useState(false);

  const handleExportAllCSV = async () => {
    try {
      setExportingAll(true);
      const { data } = await executeFilteredInvoicesQuery({ limit: 2000 });
      exportSalesToCSV(data as any);
    } catch (err: any) {
      console.error("Failed to export all invoices:", err);
      setError(err?.message || "Failed to export invoices.");
    } finally {
      setExportingAll(false);
    }
  };

  const tabItems = [
    { id: "all", label: `All (${totalCount})` },
    { id: "paid", label: `Paid (${statusCounts.paid || 0})` },
    { id: "partial", label: `Partial (${statusCounts.partial || 0})` },
    { id: "draft", label: `Draft (${statusCounts.draft || 0})` },
    { id: "unpaid", label: `Unpaid (${statusCounts.unpaid || 0})` },
    { id: "amended", label: `Amended (${statusCounts.amended || 0})` },
    { id: "cancelled", label: `Cancelled (${statusCounts.cancelled || 0})` }
  ];

  const salesColumns: DataTableColumn<Invoice>[] = [
    {
      key: 'invoice',
      header: 'Invoice',
      width: 'w-[21%]',
      cell: (inv) => {
        const code = formatInvoiceCode(inv.invoice_code, inv.created_at);
        return (
          <div className="min-w-0">
            <div className="font-mono font-bold text-xs text-admin-text-primary truncate" title={code}>
              {code}
            </div>
            <div className="text-[11px] text-admin-text-muted truncate">{formatDate(inv.created_at)}</div>
          </div>
        );
      },
    },
    {
      key: 'customer',
      header: 'Customer',
      width: 'w-[25%]',
      cell: (inv) => (
        <div className="min-w-0">
          <div className="font-semibold text-admin-text-primary truncate" title={inv.customer_name}>
            {inv.customer_name}
          </div>
          <div className="text-admin-text-muted text-xs truncate">{inv.customer_contact || '-'}</div>
        </div>
      ),
    },
    {
      key: 'payment',
      header: 'Payment',
      width: 'w-[16%]',
      hideBelow: 'lg',
      cell: (inv) => (
        <div className="min-w-0">
          <div className="text-admin-text-secondary truncate">{inv.payment_method || '-'}</div>
          <div className="text-[11px] text-admin-text-muted truncate">
            {inv.created_by_user?.name || 'Unknown'}
          </div>
        </div>
      ),
    },
    {
      key: 'tax',
      header: 'Tax Regime',
      width: 'w-[12%]',
      hideBelow: 'xl',
      cell: (inv) => <TaxRegimeBadge regime={inv.tax_regime} />,
    },
    {
      key: 'status',
      header: 'Status',
      width: 'w-[12%]',
      cell: (inv) => <InvoiceStatusBadge status={inv.status} />,
    },
    {
      key: 'total',
      header: 'Total',
      width: 'w-[14%]',
      align: 'right',
      cell: (inv) => (
        <div className="min-w-0">
          <div className="font-bold text-admin-text-primary truncate tabular-nums">
            {formatCurrency(Number(inv.grand_total || 0))}
          </div>
          <div className="text-[11px] text-admin-text-muted lg:hidden truncate">
            {inv.payment_method || '-'}
          </div>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5 w-full max-w-full min-w-0">
      <PageHeader
        title="Invoices & Sales"
        description="Create, search, filter, and export customer invoices."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" leftIcon={<PlusCircle size={15} />} onClick={() => router.push("/sales/new")}>
              Create Invoice
            </Button>
            <Button size="sm" variant="outline" leftIcon={<Download size={15} />} onClick={() => exportSalesToCSV(invoices as any)}>
              Export page
            </Button>
            <Button size="sm" variant="outline" leftIcon={<Download size={15} />} isLoading={exportingAll} onClick={handleExportAllCSV}>
              Export all
            </Button>
          </div>
        }
      />

      <Tabs items={tabItems} activeId={statusFilter} onChange={handleStatusChange} />

      <Card noAccentLine className="p-4 flex flex-col gap-3 bg-admin-bg-surface border border-admin-border rounded-lg shadow-xs">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
          <div className="relative w-full min-w-0 sm:flex-1 sm:min-w-[200px] sm:max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-admin-text-muted" size={16} />
            <Input
              type="text"
              placeholder="Search invoice code, name, phone..."
              value={searchQuery}
              onChange={(event) => handleSearchChange(event.target.value)}
              className="pl-9 pr-11 h-11 sm:h-10 text-sm w-full"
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

          <div className={FILTER_FIELD_CLASSES.datePair}>
            <Input
              type="date"
              value={dateFrom}
              onChange={(event) => handleDateFromChange(event.target.value)}
              className={`h-11 sm:h-10 text-sm ${FILTER_FIELD_CLASSES.date}`}
              aria-label="Date From"
            />
            <span className="text-xs text-admin-text-muted sm:px-0.5">to</span>
            <Input
              type="date"
              value={dateTo}
              onChange={(event) => handleDateToChange(event.target.value)}
              className={`h-11 sm:h-10 text-sm ${FILTER_FIELD_CLASSES.date}`}
              aria-label="Date To"
            />
          </div>

          <div className={FILTER_FIELD_CLASSES.select}>
            <Select value={paymentFilter} onChange={(event) => handlePaymentChange(event.target.value)} className="h-11 sm:h-10 w-full text-sm" aria-label="Payment Method">
              <option value="All">All Methods</option>
              <option value="Cash">Cash</option>
              <option value="Card">Card</option>
              <option value="UPI">UPI</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Other">Other</option>
            </Select>
          </div>
        </div>

        {/* Active Filters Summary Bar */}
        <ActiveFiltersBar filters={activeFilters} onClearAll={handleClearFilters} />
      </Card>

      {/* Main Content */}
      {error ? (
        <ErrorState message={error} onRetry={fetchInvoices} />
      ) : (
        <DataTable
          data={invoices}
          columns={salesColumns}
          keyExtractor={(inv) => inv.id}
          onRowClick={(inv) => router.push(`/sales/${inv.id}`)}
          isLoading={loading}
          skeletonRows={6}
          skeletonCols={5}
          emptyState={
            <EmptyState
              icon={<Receipt size={40} className="text-admin-text-muted" />}
              heading="No invoices found"
              subtext="Try adjusting your filters or create a new invoice."
              asCard={false}
              action={<Button variant="outline" size="sm" onClick={handleClearFilters}>Clear Filters</Button>}
            />
          }
          renderMobileCard={(inv) => (
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="min-w-0">
                  <p className="font-mono font-bold text-xs text-admin-text-primary truncate">
                    {formatInvoiceCode(inv.invoice_code, inv.created_at)}
                  </p>
                  <p className="font-semibold text-sm text-admin-text-primary truncate">{inv.customer_name}</p>
                  <p className="text-xs text-admin-text-muted truncate">{inv.customer_contact || '-'}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-bold text-sm text-admin-text-primary">{formatCurrency(Number(inv.grand_total || 0))}</p>
                  <div className="mt-1"><InvoiceStatusBadge status={inv.status} /></div>
                </div>
              </div>
              <div className="flex items-center justify-between text-xs text-admin-text-muted pt-1">
                <span>{inv.payment_method || '-'} · {inv.created_by_user?.name || 'Unknown'}</span>
                <span>{formatDate(inv.created_at)}</span>
              </div>
            </div>
          )}
          footer={
            invoices.length > 0 ? (
              <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={setCurrentPage} />
            ) : undefined
          }
        />
      )}
    </div>
  );
}
