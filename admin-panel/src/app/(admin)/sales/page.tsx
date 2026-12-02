"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Invoice } from "@/types/sales";
import { exportSalesToCSV } from "@/utils/salesCsv";
import { ActiveFiltersBar, ActiveFilterItem } from "@/components/common/ActiveFiltersBar";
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
import { useDebounceValue, formatCurrency, formatInvoiceCode, getInvoiceSearchPatterns } from '@repairshop/shared';
import { formatDate } from "@/utils/formatDate";

function InvoiceStatusBadge({ status }: { status: Invoice["status"] }) {
  const variant = status === "paid" ? "success" : status === "cancelled" ? "danger" : "warning";
  return <Badge variant={variant}>{status.toUpperCase()}</Badge>;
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
  const PAGE_SIZE = 20;

  const fetchTabCounts = useCallback(async () => {
    try {
      const [allRes, draftRes, paidRes, cancelledRes] = await Promise.all([
        supabase.from('invoices').select('id', { count: 'exact', head: true }),
        supabase.from('invoices').select('id', { count: 'exact', head: true }).ilike('status', 'draft'),
        supabase.from('invoices').select('id', { count: 'exact', head: true }).ilike('status', 'paid'),
        supabase.from('invoices').select('id', { count: 'exact', head: true }).ilike('status', 'cancelled'),
      ]);

      setStatusCounts({
        draft: draftRes.count ?? 0,
        paid: paidRes.count ?? 0,
        cancelled: cancelledRes.count ?? 0,
      });
      setTotalCount(allRes.count ?? 0);
    } catch (err) {
      console.error('Error fetching invoice tab counts:', err);
    }
  }, []);

  const fetchInvoices = useCallback(async (cancelled = false) => {
    try {
      if (!cancelled) {
        setLoading(true);
        setError(null);
      }

      let matchedSaleIds: string[] = [];
      if (debouncedSearchQuery) {
        const queryStr = `%${debouncedSearchQuery}%`;
        const { data: itemMatches } = await supabase
          .from("invoice_items")
          .select("invoice_id")
          .or(`serial_number.ilike.${queryStr},item_name.ilike.${queryStr}`);
        if (itemMatches && itemMatches.length > 0) {
          matchedSaleIds = itemMatches.map(i => i.invoice_id).filter(Boolean);
        }
      }

      let query = supabase
        .from("invoices")
        .select("*, created_by_user:users(name)", { count: "exact" })
        .order("created_at", { ascending: false });

      if (statusFilter !== "all") query = query.ilike("status", statusFilter);
      if (paymentFilter !== "All") query = query.eq("payment_method", paymentFilter);
      if (dateFrom) query = query.gte("created_at", new Date(dateFrom).toISOString());
      if (dateTo) {
        const to = new Date(dateTo);
        to.setHours(23, 59, 59, 999);
        query = query.lte("created_at", to.toISOString());
      }
      if (debouncedSearchQuery) {
        const queryStr = `%${debouncedSearchQuery}%`;
        const codeFilters = getInvoiceSearchPatterns(debouncedSearchQuery).map(p => `invoice_code.ilike.${p}`).join(',');
        let orString = `${codeFilters},customer_name.ilike.${queryStr},customer_contact.ilike.${queryStr},customer_email.ilike.${queryStr},customer_gstin.ilike.${queryStr},notes.ilike.${queryStr}`;
        if (matchedSaleIds.length > 0) {
          orString += `,id.in.(${matchedSaleIds.join(',')})`;
        }
        query = query.or(orString);
      }

      const from = (currentPage - 1) * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      const { data, error: queryError, count } = await query.range(from, to);

      if (cancelled) return;
      if (queryError) throw queryError;
      if (data) setInvoices(data as Invoice[]);
      if (count !== null) setTotalPages(Math.ceil(count / PAGE_SIZE) || 1);
    } catch (err: unknown) {
      if (cancelled) return;
      console.error(err);
      setError(err instanceof Error ? err.message : "Failed to fetch invoices.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, paymentFilter, debouncedSearchQuery, dateFrom, dateTo, currentPage]);

  useEffect(() => {
    fetchTabCounts();
  }, [fetchTabCounts]);

  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, paymentFilter, debouncedSearchQuery, dateFrom, dateTo]);

  useEffect(() => {
    setStatusFilter(searchParams.get("status") || "all");
    setSearchQuery(searchParams.get("search") || "");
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

  const handleClearFilters = () => {
    setSearchQuery("");
    setDateFrom("");
    setDateTo("");
    setPaymentFilter("All");
    setStatusFilter("all");
  };

  const activeFilters = useMemo(() => {
    const list: ActiveFilterItem[] = [];
    if (searchQuery.trim()) {
      list.push({
        id: 'search',
        label: 'Search',
        value: `"${searchQuery.trim()}"`,
        onRemove: () => setSearchQuery(''),
      });
    }
    if (dateFrom) {
      list.push({
        id: 'dateFrom',
        label: 'From',
        value: dateFrom,
        onRemove: () => setDateFrom(''),
      });
    }
    if (dateTo) {
      list.push({
        id: 'dateTo',
        label: 'To',
        value: dateTo,
        onRemove: () => setDateTo(''),
      });
    }
    if (paymentFilter !== 'All') {
      list.push({
        id: 'payment',
        label: 'Method',
        value: paymentFilter,
        onRemove: () => setPaymentFilter('All'),
      });
    }
    if (statusFilter !== 'all') {
      list.push({
        id: 'status',
        label: 'Status',
        value: statusFilter.toUpperCase(),
        onRemove: () => setStatusFilter('all'),
      });
    }
    return list;
  }, [searchQuery, dateFrom, dateTo, paymentFilter, statusFilter]);

  const [exportingAll, setExportingAll] = useState(false);

  const handleExportAllCSV = async () => {
    try {
      setExportingAll(true);
      let query = supabase
        .from("invoices")
        .select("*, created_by_user:users(name)")
        .order("created_at", { ascending: false })
        .limit(2000);
      if (statusFilter !== "all") query = query.ilike("status", statusFilter);
      if (paymentFilter !== "All") query = query.eq("payment_method", paymentFilter);
      if (dateFrom) query = query.gte("created_at", new Date(dateFrom).toISOString());
      if (dateTo) {
        const to = new Date(dateTo);
        to.setHours(23, 59, 59, 999);
        query = query.lte("created_at", to.toISOString());
      }
      const { data, error: expErr } = await query;
      if (expErr) throw expErr;
      exportSalesToCSV((data || []) as any);
    } catch (err: any) {
      console.error("Failed to export all invoices:", err);
    } finally {
      setExportingAll(false);
    }
  };

  const tabItems = [
    { id: "all", label: `All (${totalCount})` },
    { id: "draft", label: `Draft (${statusCounts.draft || 0})` },
    { id: "paid", label: `Paid (${statusCounts.paid || 0})` },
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

      <Tabs items={tabItems} activeId={statusFilter} onChange={setStatusFilter} />

      <Card noAccentLine className="p-4 flex flex-col gap-3 bg-admin-bg-surface border border-admin-border rounded-lg shadow-xs">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
          <div className="relative w-full sm:flex-1 sm:min-w-[180px] max-w-sm min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-admin-text-muted" size={16} />
            <Input
              type="text"
              placeholder="Search invoice code, name, phone..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              className="pl-9 h-10 text-sm w-full"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Input
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
              className="h-10 text-sm w-36"
              aria-label="Date From"
            />
            <span className="text-xs text-admin-text-muted">to</span>
            <Input
              type="date"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
              className="h-10 text-sm w-36"
              aria-label="Date To"
            />
          </div>

          <div className="w-full sm:w-40 min-w-0">
            <Select value={paymentFilter} onChange={(event) => setPaymentFilter(event.target.value)} className="h-10 text-sm" aria-label="Payment Method">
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
