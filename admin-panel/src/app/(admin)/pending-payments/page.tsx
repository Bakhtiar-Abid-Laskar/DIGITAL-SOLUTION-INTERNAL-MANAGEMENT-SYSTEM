"use client";

import React, { useEffect, useState, useMemo, useCallback, memo } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { 
  CreditCard, 
  Download, 
  RefreshCw, 
  AlertCircle,
  FileText,
  MessageCircle,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Plus,
  Users,
  Wallet
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { PageHeader } from "@/components/common/PageHeader";
import { StatCard } from "@/components/common/StatCard";
import { SearchFilterBar } from "@/components/common/SearchFilterBar";
import { DataTable, DataTableColumn } from "@/components/common/DataTable";
import { Button } from "@/components/common/Button";
import { Badge } from "@/components/common/Badge";
import { Modal } from "@/components/common/Modal";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { Pagination } from "@/components/common/Pagination";
import { buildMoneyReceiptHtml, printHtmlViaIframe } from "@/utils/receiptHtml";
import { Textarea } from "@/components/common/Textarea";
import { ErrorState } from "@/components/common/ErrorState";
import { EmptyState } from "@/components/common/EmptyState";
import {
  formatCurrency,
  formatInvoiceCode,
  buildWhatsAppLink,
  buildWhatsAppMessage,
  buildPendingPaymentReminderPayload,
  buildPendingPaymentReminderRequest,
  getAttendanceDateIST,
  matchesPhoneSearch,
  POSTGREST_NON_COLLECTIBLE_INVOICE_STATUS_LIST,
  isInvoiceExcludedFromTotals,
  sanitizeSearchTerm,
  WhatsAppEventType,
  useDebounceValue,
} from '@repairshop/shared';
import { formatDate } from "@/utils/formatDate";
import { useToast } from "@/components/common/ToastProvider";
import { Skeleton } from "@/components/common/Skeleton";

function PendingGroupCardSkeleton() {
  return (
    <div className="border border-admin-border rounded-xl bg-admin-bg-surface overflow-hidden shadow-xs p-4 space-y-4">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Skeleton className="w-10 h-10 rounded-full shrink-0" />
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-36 rounded" />
            <Skeleton className="h-3 w-28 rounded" />
          </div>
        </div>
        <div className="flex items-center gap-3 w-full md:w-auto justify-between md:justify-end">
          <div className="space-y-1 text-right">
            <Skeleton className="h-3 w-20 rounded ml-auto" />
            <Skeleton className="h-5 w-24 rounded ml-auto" />
          </div>
          <Skeleton className="h-8 w-24 rounded-lg" />
        </div>
      </div>
    </div>
  );
}

interface PendingInvoiceItem {
  id: string; // invoices.id
  type: 'Job' | 'Sale';
  reference: string;
  grand_total: number;
  amount_paid: number;
  balance: number;
  created_at: string;
  job_id?: string | null;
}

interface CustomerPendingGroup {
  key: string;
  customerId?: string | null;
  customerName: string;
  customerContact: string;
  totalPendingBalance: number;
  totalInvoiced: number;
  totalPaid: number;
  invoices: PendingInvoiceItem[];
}

function parsePendingInvoicesToGroups(rows: any[]): CustomerPendingGroup[] {
  const groupsMap = new Map<string, CustomerPendingGroup>();

  rows.forEach((inv: any) => {
    if (isInvoiceExcludedFromTotals(inv.status, { excludeDraft: true })) {
      return;
    }
    const total = Number(inv.grand_total) || 0;
    const paid = Number(inv.amount_paid) || 0;
    const balance = inv.balance !== undefined ? Number(inv.balance) : Math.max(0, total - paid);

    if (balance > 0) {
      const isJob = !!inv.job_id;
      let name = inv.customer_name;
      if (!name || name.trim() === '') {
        name = (isJob && (inv.jobs?.customer_name || inv.job_customer_name)) ? (inv.jobs?.customer_name || inv.job_customer_name) : 'Unknown';
      }
      let contact = inv.customer_contact;
      if (!contact || contact.trim() === '') {
        contact = (isJob && (inv.jobs?.customer_contact || inv.job_customer_contact)) ? (inv.jobs?.customer_contact || inv.job_customer_contact) : '';
      }

      name = (name || 'Unknown').replace(/\n/g, ' ').trim();
      contact = (contact || '').replace(/\n/g, ' ').trim();

      const groupKey = inv.customer_id ? `cid_${inv.customer_id}` : `contact_${contact || name.toLowerCase()}`;

      if (!groupsMap.has(groupKey)) {
        groupsMap.set(groupKey, {
          key: groupKey,
          customerId: inv.customer_id || null,
          customerName: name,
          customerContact: contact,
          totalPendingBalance: 0,
          totalInvoiced: 0,
          totalPaid: 0,
          invoices: []
        });
      }

      const group = groupsMap.get(groupKey)!;
      group.totalPendingBalance += balance;
      group.totalInvoiced += total;
      group.totalPaid += paid;
      group.invoices.push({
        id: inv.id,
        type: isJob ? 'Job' : 'Sale',
        reference: (isJob && (inv.jobs?.job_code || inv.job_code)) ? (inv.jobs?.job_code || inv.job_code) : formatInvoiceCode(inv.invoice_code, inv.created_at),
        grand_total: total,
        amount_paid: paid,
        balance: balance,
        created_at: inv.created_at,
        job_id: inv.job_id || null,
      });
    }
  });

  const groupsArray = Array.from(groupsMap.values());
  groupsArray.forEach(g => {
    g.invoices.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  });

  groupsArray.sort((a, b) => b.totalPendingBalance - a.totalPendingBalance);
  return groupsArray;
}

export default function PendingPaymentsPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearchQuery = useDebounceValue(searchQuery, 300);
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 15;

  // Record Payment Modal State
  const [activePaymentInvoice, setActivePaymentInvoice] = useState<{
    invoice: PendingInvoiceItem;
    customerName: string;
    customerContact: string;
  } | null>(null);

  // TanStack Query for Cached Pending Invoices with RPC
  const { 
    data: customerGroups = [], 
    isLoading: loading, 
    error: queryError, 
    refetch: fetchData 
  } = useQuery<CustomerPendingGroup[]>({
    queryKey: ['pending-payments-groups'],
    queryFn: async () => {
      // 1. High-Performance get_pending_invoices RPC (filters on database engine)
      const { data: rpcData, error: rpcError } = await supabase.rpc('get_pending_invoices');
      if (!rpcError && rpcData) {
        return parsePendingInvoicesToGroups(rpcData);
      }

      // 2. Fallback query if RPC unavailable
      console.warn('RPC get_pending_invoices fallback:', rpcError);
      const { data: invoicesData, error: invoicesError } = await supabase
        .from('invoices')
        .select(`
          id,
          invoice_code,
          customer_id,
          customer_name,
          customer_contact,
          status,
          grand_total,
          amount_paid,
          created_at,
          paid_at,
          job_id,
          jobs ( job_code, customer_name, customer_contact )
        `)
        .gt('grand_total', 0)
        .not('status', 'in', POSTGREST_NON_COLLECTIBLE_INVOICE_STATUS_LIST);

      if (invoicesError) throw invoicesError;
      const fallbackRows = invoicesData || [];
      const fallbackIds = fallbackRows.map((inv: any) => inv.id);
      const paidByInvoice = new Map<string, number>();
      if (fallbackIds.length > 0) {
        const { data: payRows } = await supabase
          .from('invoice_payments')
          .select('invoice_id, amount')
          .in('invoice_id', fallbackIds);
        (payRows || []).forEach((p: any) => {
          paidByInvoice.set(p.invoice_id, (paidByInvoice.get(p.invoice_id) || 0) + (Number(p.amount) || 0));
        });
      }
      return parsePendingInvoicesToGroups(
        fallbackRows.map((inv: any) => ({
          ...inv,
          amount_paid: paidByInvoice.get(inv.id) ?? 0,
        }))
      );
    },
  });

  const error = queryError instanceof Error ? queryError.message : null;

  // Auto-expand top 3 groups by default on initial data load
  useEffect(() => {
    if (customerGroups.length > 0 && expandedKeys.size === 0) {
      setExpandedKeys(new Set(customerGroups.slice(0, 3).map(g => g.key)));
    }
  }, [customerGroups, expandedKeys.size]);

  // Real-time subscription to auto-invalidate cache
  useEffect(() => {
    const channel = supabase
      .channel('admin-pending-payments-channel')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'invoices' },
        () => {
          queryClient.invalidateQueries({ queryKey: ['pending-payments-groups'] });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'invoice_payments' },
        () => {
          queryClient.invalidateQueries({ queryKey: ['pending-payments-groups'] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient]);

  // Client-side filtering by customer name, contact, or invoice reference
  const filteredGroups = useMemo(() => {
    const q = sanitizeSearchTerm(debouncedSearchQuery).toLowerCase();
    if (!q) return customerGroups;
    return customerGroups.filter(g => {
      const matchCustomer =
        g.customerName.toLowerCase().includes(q) ||
        matchesPhoneSearch(g.customerContact, q);
      const matchInvoice = g.invoices.some(inv => inv.reference.toLowerCase().includes(q));
      return matchCustomer || matchInvoice;
    });
  }, [customerGroups, debouncedSearchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredGroups.length / PAGE_SIZE));
  const paginatedGroups = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredGroups.slice(start, start + PAGE_SIZE);
  }, [filteredGroups, currentPage]);

  const summary = useMemo(() => {
    let customerCount = filteredGroups.length;
    let totalInvoices = 0;
    let totalBalance = 0;

    filteredGroups.forEach(g => {
      totalInvoices += g.invoices.length;
      totalBalance += g.totalPendingBalance;
    });

    return {
      customerCount,
      totalInvoices,
      totalBalance,
    };
  }, [filteredGroups]);

  const toggleExpand = useCallback((key: string) => {
    setExpandedKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const expandAll = () => {
    setExpandedKeys(new Set(filteredGroups.map(g => g.key)));
  };

  const collapseAll = () => {
    setExpandedKeys(new Set());
  };

  // Open Record Payment Modal
  const openRecordPaymentModal = useCallback((invoice: PendingInvoiceItem, customerName: string, customerContact: string) => {
    setActivePaymentInvoice({ invoice, customerName, customerContact });
  }, []);

  const handleSendWhatsAppReminder = useCallback(async (invoice: PendingInvoiceItem, customerName: string, customerContact: string) => {
    if (!customerContact) {
      showToast("No contact number available for this customer.", "error");
      return;
    }
    const reminderInput = {
      customerName,
      customerContact,
      reference: invoice.reference,
      totalAmount: invoice.grand_total,
      balanceDue: invoice.balance,
      invoiceId: invoice.id,
      jobId: invoice.job_id || undefined,
    };
    const msg = buildWhatsAppMessage(
      WhatsAppEventType.PAYMENT_PENDING,
      buildPendingPaymentReminderPayload(reminderInput)
    );

    try {
      showToast(`Queuing WhatsApp reminder for ${customerName}...`, 'info');
      const { data, error } = await supabase.functions.invoke('notify-on-finance-event', {
        body: buildPendingPaymentReminderRequest(reminderInput),
      });

      if (!error && data?.success) {
        if (data?.skipped) {
          showToast('Pending payment WhatsApp notifications are disabled in WhatsApp Settings.', 'info');
        } else {
          showToast(`WhatsApp reminder queued for ${customerName}`, 'success');
        }
        return;
      }

      const url = buildWhatsAppLink(customerContact, msg);
      if (url) {
        window.open(url, '_blank', 'noopener,noreferrer');
        showToast('Opened WhatsApp chat draft', 'info');
      } else {
        showToast('Invalid customer contact number for WhatsApp.', 'error');
      }
    } catch {
      const url = buildWhatsAppLink(customerContact, msg);
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    }
  }, [showToast]);

  const handleOpenCustomerLedger = useCallback((group: CustomerPendingGroup) => {
    if (group.customerId) {
      router.push(`/customers?customerId=${encodeURIComponent(group.customerId)}&tab=ledger`);
    } else {
      router.push(`/customers?search=${encodeURIComponent(group.customerName)}&tab=ledger`);
    }
  }, [router]);

  const handleExportXLSX = async () => {
    if (filteredGroups.length === 0) {
      showToast("No data to export", "error");
      return;
    }

    try {
      const XLSX = await import('xlsx');
      const wsData: any[][] = [];

      // Letterhead
      wsData.push(['Digital Solution — Pending Payments Summary']);
      wsData.push(['Generated On:', new Date().toLocaleString('en-IN')]);
      wsData.push(['Total Customers with Dues:', summary.customerCount]);
      wsData.push(['Total Outstanding Balance:', summary.totalBalance]);
      wsData.push([]);

      // Headers
      wsData.push([
        'Customer Name',
        'Customer Phone',
        'Reference (Invoice/Job)',
        'Type',
        'Invoice Date',
        'Grand Total',
        'Amount Paid',
        'Balance Due'
      ]);

      filteredGroups.forEach(group => {
        group.invoices.forEach(inv => {
          wsData.push([
            group.customerName,
            group.customerContact || '—',
            inv.reference,
            inv.type,
            formatDate(inv.created_at),
            inv.grand_total,
            inv.amount_paid,
            inv.balance
          ]);
        });
      });

      const ws = XLSX.utils.aoa_to_sheet(wsData);
      ws['!cols'] = [
        { wch: 24 },
        { wch: 18 },
        { wch: 20 },
        { wch: 12 },
        { wch: 14 },
        { wch: 14 },
        { wch: 14 },
        { wch: 16 }
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Pending_Payments");
      XLSX.writeFile(wb, `pending-payments-grouped-${getAttendanceDateIST()}.xlsx`);
      showToast("Pending payments exported to XLSX!", "success");
    } catch (e) {
      console.error(e);
      showToast('Export failed', 'error');
    }
  };

  return (
    <div className="space-y-6 h-full flex flex-col max-w-7xl mx-auto w-full">
      <PageHeader
        title="Pending Payments"
        description="Grouped customer accounts with outstanding balances. Collect installments and sync live."
        actions={
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<RefreshCw size={14} />}
              onClick={() => { fetchData(); }}
              isLoading={loading}
            >
              Refresh
            </Button>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Download size={14} />}
              onClick={handleExportXLSX}
              disabled={filteredGroups.length === 0}
            >
              Export XLSX
            </Button>
          </div>
        }
      />

      {/* Top Stat Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatCard 
          title="Customers with Dues"
          value={summary.customerCount}
          detail="Individual customer accounts"
          icon={<Users size={18} />}
          tone="info"
        />
        <StatCard 
          title="Total Pending Invoices"
          value={summary.totalInvoices}
          detail="Unpaid or partial jobs/sales"
          icon={<FileText size={18} />}
          tone="warning"
        />
        <StatCard 
          title="Total Balance Outstanding"
          value={formatCurrency(summary.totalBalance)}
          detail="Combined receivables across accounts"
          icon={<AlertCircle size={18} />}
          tone="danger"
        />
      </div>

      {/* Search & Bulk Expand Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex-1">
          <SearchFilterBar
            searchQuery={searchQuery}
            onSearchChange={(val) => {
              setSearchQuery(val);
              setCurrentPage(1);
            }}
            searchPlaceholder="Search by customer name, phone number, or invoice/job code..."
            showClearButton={Boolean(searchQuery)}
            onClearFilters={() => {
              setSearchQuery("");
              setCurrentPage(1);
            }}
          />
        </div>
        {filteredGroups.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="ghost" size="sm" onClick={expandAll} className="text-xs">
              Expand All
            </Button>
            <Button variant="ghost" size="sm" onClick={collapseAll} className="text-xs">
              Collapse All
            </Button>
          </div>
        )}
      </div>

      {/* Main Customer Grouped List */}
      {error ? (
        <ErrorState message={error} onRetry={fetchData} />
      ) : loading && customerGroups.length === 0 ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <PendingGroupCardSkeleton key={i} />
          ))}
        </div>
      ) : filteredGroups.length === 0 ? (
        <EmptyState
          icon={<CreditCard size={40} className="text-admin-text-muted" />}
          heading="No pending payments"
          subtext={searchQuery ? "No customer accounts match your search." : "All customer accounts are completely settled and up to date!"}
        />
      ) : (
        <div className="space-y-4">
          {paginatedGroups.map(group => (
            <CustomerPendingGroupCard
              key={group.key}
              group={group}
              isExpanded={expandedKeys.has(group.key)}
              onToggleExpand={toggleExpand}
              onOpenLedger={handleOpenCustomerLedger}
              onSendWhatsApp={handleSendWhatsAppReminder}
              onRecordPayment={openRecordPaymentModal}
            />
          ))}
          {filteredGroups.length > PAGE_SIZE && (
            <div className="bg-admin-bg-surface border border-admin-border rounded-lg overflow-hidden">
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                totalItems={filteredGroups.length}
                pageSize={PAGE_SIZE}
                onPageChange={setCurrentPage}
              />
            </div>
          )}
        </div>
      )}

      {/* Record Installment Payment Modal */}
      {activePaymentInvoice && (
        <RecordInstallmentModal
          activeInvoice={activePaymentInvoice}
          onClose={() => setActivePaymentInvoice(null)}
          onSuccess={() => {
            setActivePaymentInvoice(null);
            fetchData();
          }}
        />
      )}
    </div>
  );
}

interface CustomerPendingGroupCardProps {
  group: CustomerPendingGroup;
  isExpanded: boolean;
  onToggleExpand: (key: string) => void;
  onOpenLedger: (group: CustomerPendingGroup) => void;
  onSendWhatsApp: (inv: PendingInvoiceItem, customerName: string, customerContact: string) => void;
  onRecordPayment: (inv: PendingInvoiceItem, customerName: string, customerContact: string) => void;
}

const CustomerPendingGroupCard = React.memo(function CustomerPendingGroupCard({
  group,
  isExpanded,
  onToggleExpand,
  onOpenLedger,
  onSendWhatsApp,
  onRecordPayment,
}: CustomerPendingGroupCardProps) {
  return (
    <div className="border border-admin-border rounded-xl bg-admin-bg-surface overflow-hidden">
      {/* Customer Group Header */}
      <div className="p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 hover:bg-admin-bg-subtle/60 transition-colors">
        <button
          type="button"
          onClick={() => onToggleExpand(group.key)}
          aria-expanded={isExpanded}
          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent rounded-md"
        >
          <div className="w-10 h-10 rounded-full bg-admin-accent-subtle border border-admin-border text-admin-accent-text flex items-center justify-center font-bold text-sm shrink-0">
            {group.customerName.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-admin-text-primary text-base leading-tight truncate">
                {group.customerName}
              </h3>
              <Badge variant="neutral" className="tabular-nums">
                {group.invoices.length} {group.invoices.length === 1 ? 'invoice' : 'invoices'}
              </Badge>
            </div>
            <p className="text-xs text-admin-text-secondary mt-0.5 font-mono">
              {group.customerContact || 'No contact on file'}
            </p>
          </div>
        </button>

        {/* Right side: Combined total balance & Actions */}
        <div className="flex items-center justify-between md:justify-end gap-3 w-full md:w-auto pt-2 md:pt-0 border-t md:border-t-0 border-admin-border">
          <div className="text-left md:text-right">
            <div className="text-xs text-admin-text-secondary font-medium uppercase tracking-wider">
              Total Outstanding
            </div>
            <div className="text-lg font-bold text-admin-urgent-fg font-mono tabular-nums">
              {formatCurrency(group.totalPendingBalance)}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onOpenLedger(group)}
              className="text-xs text-admin-accent-text bg-admin-accent-subtle border-admin-border hover:bg-admin-bg-hover"
              leftIcon={<ExternalLink size={12} />}
            >
              View Ledger
            </Button>

            <button
              type="button"
              onClick={() => onToggleExpand(group.key)}
              aria-expanded={isExpanded}
              aria-label={isExpanded ? `Collapse ${group.customerName}` : `Expand ${group.customerName}`}
              className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center rounded-md text-admin-text-secondary hover:text-admin-text-primary hover:bg-admin-bg-subtle transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent"
              title={isExpanded ? "Collapse" : "Expand"}
            >
              {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </button>
          </div>
        </div>
      </div>

      {/* Expanded Customer Invoices Table */}
      {isExpanded && (
        <div className="border-t border-admin-border bg-admin-bg-subtle p-3 sm:p-4 min-w-0">
          <DataTable<PendingInvoiceItem>
            data={group.invoices}
            keyExtractor={(inv) => inv.id}
            tableClassName="text-xs"
            columns={[
              {
                key: 'reference',
                header: 'Reference',
                width: 'w-[24%]',
                cell: (inv) => (
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-admin-text-primary truncate" title={inv.reference}>
                      {inv.reference}
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-admin-text-secondary">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded font-semibold ${
                          inv.type === 'Job' ? 'bg-admin-progress-bg text-admin-progress-text' : 'bg-admin-completed-bg text-admin-completed-text'
                        }`}
                      >
                        {inv.type}
                      </span>
                      <span className="truncate">{formatDate(inv.created_at)}</span>
                    </div>
                  </div>
                ),
              },
              {
                key: 'grand_total',
                header: 'Total',
                width: 'w-[16%]',
                align: 'right',
                hideBelow: 'lg',
                cell: (inv) => (
                  <span className="font-mono text-admin-text-secondary tabular-nums">
                    {formatCurrency(inv.grand_total)}
                  </span>
                ),
              },
              {
                key: 'paid',
                header: 'Paid',
                width: 'w-[16%]',
                align: 'right',
                hideBelow: 'xl',
                cell: (inv) => (
                  <span className="font-mono text-admin-completed-text font-semibold tabular-nums">
                    {formatCurrency(inv.amount_paid)}
                  </span>
                ),
              },
              {
                key: 'balance',
                header: 'Balance Due',
                width: 'w-[18%]',
                align: 'right',
                cell: (inv) => (
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-admin-urgent-fg tabular-nums">{formatCurrency(inv.balance)}</div>
                    <div className="text-[10px] text-admin-text-secondary lg:hidden tabular-nums">
                      of {formatCurrency(inv.grand_total)}
                    </div>
                  </div>
                ),
              },
              {
                key: 'actions',
                header: 'Actions',
                width: 'w-[26%]',
                align: 'right',
                cell: (inv) => (
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    {group.customerContact && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onSendWhatsApp(inv, group.customerName, group.customerContact)}
                        className="px-2.5 text-xs text-admin-text-secondary"
                        leftIcon={<MessageCircle size={13} />}
                      >
                        Notify
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onRecordPayment(inv, group.customerName, group.customerContact)}
                      className="px-2.5 text-xs text-admin-completed-text border-admin-completed-border bg-admin-completed-bg/50 hover:bg-admin-completed-bg"
                      leftIcon={<Plus size={13} />}
                    >
                      Pay
                    </Button>
                  </div>
                ),
              },
            ]}
            renderMobileCard={(inv) => (
              <div className="space-y-2 min-w-0">
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="min-w-0">
                    <p className="font-mono font-bold text-xs text-admin-text-primary truncate">{inv.reference}</p>
                    <p className="text-xs text-admin-text-secondary">{inv.type} · {formatDate(inv.created_at)}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono font-bold text-sm text-admin-urgent-fg tabular-nums">{formatCurrency(inv.balance)}</p>
                    <p className="text-[11px] text-admin-text-secondary tabular-nums">of {formatCurrency(inv.grand_total)}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-admin-border">
                  {group.customerContact && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onSendWhatsApp(inv, group.customerName, group.customerContact)}
                      className="px-2.5 text-xs text-admin-text-secondary"
                      leftIcon={<MessageCircle size={13} />}
                    >
                      Notify
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onRecordPayment(inv, group.customerName, group.customerContact)}
                    className="px-3 text-xs text-admin-completed-text border-admin-completed-border bg-admin-completed-bg/50 hover:bg-admin-completed-bg"
                    leftIcon={<Plus size={13} />}
                  >
                    Record Payment
                  </Button>
                </div>
              </div>
            )}
          />
        </div>
      )}
    </div>
  );
});

interface RecordInstallmentModalProps {
  activeInvoice: {
    invoice: PendingInvoiceItem;
    customerName: string;
    customerContact: string;
  };
  onClose: () => void;
  onSuccess: () => void;
}

function printMoneyReceipt(
  activeInvoice: { invoice: PendingInvoiceItem; customerName: string; customerContact: string }, 
  paymentAmount: number, 
  paymentMethod: string, 
  paymentRef: string, 
  paymentNotes: string,
  rpcResult?: {
    receipt_code?: string | null;
    receipt_number?: string | null;
    grand_total?: number;
    amount_paid_before?: number;
    balance_due?: number;
    paid_at?: string | null;
    created_at?: string | null;
  } | null
) {
  const receiptHtml = buildMoneyReceiptHtml(
    {
      ...activeInvoice.invoice,
      grand_total: Number(rpcResult?.grand_total ?? activeInvoice.invoice.grand_total),
    },
    activeInvoice.customerName,
    activeInvoice.customerContact,
    paymentAmount,
    paymentMethod,
    paymentRef,
    paymentNotes,
    {
      receiptCode: rpcResult?.receipt_code || rpcResult?.receipt_number,
      amountPaidBefore: rpcResult?.amount_paid_before,
      balanceDueAfter: rpcResult?.balance_due,
      paidAt: rpcResult?.created_at || rpcResult?.paid_at || new Date().toISOString(),
    }
  );

  printHtmlViaIframe(receiptHtml);
}

function RecordInstallmentModal({ activeInvoice, onClose, onSuccess }: RecordInstallmentModalProps) {
  const { showToast } = useToast();
  const [paymentAmount, setPaymentAmount] = useState(() => activeInvoice.invoice.balance.toFixed(2));
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [paymentRef, setPaymentRef] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [printReceipt, setPrintReceipt] = useState(true);

  const handleConfirm = async () => {
    const numAmt = parseFloat(paymentAmount);
    if (isNaN(numAmt) || numAmt <= 0) {
      showToast("Please enter a valid payment amount greater than 0.", "error");
      return;
    }
    if (numAmt > activeInvoice.invoice.balance) {
      showToast(`Payment amount cannot exceed remaining balance of ${formatCurrency(activeInvoice.invoice.balance)}.`, "error");
      return;
    }

    setSubmittingPayment(true);
    try {
      const { data: rpcResult, error } = await supabase.rpc('record_installment_payment', {
        p_invoice_id: activeInvoice.invoice.id,
        p_cash_amount: numAmt,
        p_payment_method: paymentMethod,
        p_reference_number: paymentRef.trim() || null,
        p_notes: paymentNotes.trim() || null,
      });

      if (error) throw error;

      const receiptCode = rpcResult?.receipt_code || rpcResult?.receipt_number;
      showToast(
        `Recorded payment of ${formatCurrency(numAmt)}${receiptCode ? ` (${receiptCode})` : ''} for ${activeInvoice.invoice.reference}!`,
        "success"
      );
      
      if (printReceipt) {
        printMoneyReceipt(activeInvoice, numAmt, paymentMethod, paymentRef, paymentNotes, rpcResult);
      }
      
      onSuccess();
    } catch (err: any) {
      console.error('Error recording payment installment:', err);
      showToast(err.message || "Failed to record payment.", "error");
    } finally {
      setSubmittingPayment(false);
    }
  };

  return (
    <Modal
      isOpen={true}
      onClose={onClose}
      title={`Record Payment — ${activeInvoice.invoice.reference}`}
      size="md"
      closeOnOutsideClick={false}
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            disabled={submittingPayment}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleConfirm}
            isLoading={submittingPayment}
            leftIcon={<CheckCircle size={14} />}
          >
            Save Payment Installment
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="p-3 bg-slate-50 border border-admin-border rounded-lg space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-admin-text-muted">Customer:</span>
            <strong className="text-admin-text-primary">{activeInvoice.customerName}</strong>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-admin-text-muted">Total Invoiced:</span>
            <span className="font-mono">{formatCurrency(activeInvoice.invoice.grand_total)}</span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-admin-text-muted">Paid so far:</span>
            <span className="font-mono text-emerald-700">{formatCurrency(activeInvoice.invoice.amount_paid)}</span>
          </div>
          <div className="flex items-center justify-between text-xs pt-1 border-t border-admin-border font-bold">
            <span className="text-rose-600">Remaining Balance:</span>
            <span className="font-mono text-rose-600 text-sm">{formatCurrency(activeInvoice.invoice.balance)}</span>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-admin-text-secondary uppercase tracking-wider">
              Installment Amount (₹) *
            </label>
            <button 
              type="button" 
              onClick={() => setPaymentAmount(activeInvoice.invoice.balance.toFixed(2))}
              className="text-xs text-admin-accent hover:underline"
            >
              Pay Full Balance ({formatCurrency(activeInvoice.invoice.balance)})
            </button>
          </div>
          <Input
            type="number"
            min="1"
            step="any"
            value={paymentAmount}
            onChange={(e) => setPaymentAmount(e.target.value)}
            placeholder="Enter amount..."
            autoFocus
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-admin-text-secondary uppercase tracking-wider">
            Payment Method *
          </label>
          <Select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
          >
            <option value="Cash">Cash</option>
            <option value="UPI">UPI / QR Code</option>
            <option value="Card">Credit / Debit Card</option>
            <option value="Bank Transfer">Bank Transfer / NEFT</option>
          </Select>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-admin-text-secondary uppercase tracking-wider">
            Reference Number (Optional)
          </label>
          <Input
            value={paymentRef}
            onChange={(e) => setPaymentRef(e.target.value)}
            placeholder="UTR / Cheque No. / Transaction ID"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-admin-text-secondary uppercase tracking-wider">
            Notes (Optional)
          </label>
          <Textarea
            rows={2}
            value={paymentNotes}
            onChange={(e) => setPaymentNotes(e.target.value)}
            placeholder="e.g. Partial collection at counter"
          />
        </div>

        <div className="pt-2">
          <label className="flex items-center gap-2 text-sm text-admin-text-primary cursor-pointer w-max">
            <input 
              type="checkbox" 
              className="rounded border-admin-border text-admin-accent focus:ring-admin-accent w-4 h-4"
              checked={printReceipt}
              onChange={(e) => setPrintReceipt(e.target.checked)}
            />
            Generate Money Receipt
          </label>
        </div>
      </div>
    </Modal>
  );
}
