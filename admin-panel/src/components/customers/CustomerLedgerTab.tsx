"use client";

import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  ArrowDownLeft,
  RefreshCw,
  FileText,
  AlertCircle,
  FileSpreadsheet,
  Printer,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  Customer,
  formatCurrency,
  formatInvoiceCode,
  generateMoneyReceiptHtml,
  generateCustomerStatementHtml,
  isInvoiceExcludedFromTotals,
  POSTGREST_NON_COLLECTIBLE_INVOICE_STATUS_LIST,
} from '@repairshop/shared';
import { formatDate } from '@/utils/formatDate';
import { printHtmlViaIframe } from '@/utils/receiptHtml';
import { Button } from '@/components/common/Button';
import { useToast } from '@/components/common/ToastProvider';

interface InvoicePayment {
  id: string;
  invoice_id: string;
  customer_id: string;
  amount: number;
  payment_method: string;
  reference_number: string | null;
  recorded_by: string;
  receipt_code?: string | null;
  notes: string | null;
  created_at: string;
  users?: {
    id: string;
    name: string;
  } | null;
}

interface InvoiceRecord {
  id: string;
  invoice_code: string;
  grand_total: number;
  amount_paid: number;
  status: string;
  created_at: string;
  payment_method?: string;
  job_id?: string | null;
  jobs?: {
    id: string;
    job_code: string;
  } | null;
}

interface LedgerInstallmentRow {
  rowId: string;
  invoiceId: string;
  customerName: string;
  invoiceCode: string;
  jobCode: string;
  totalAmount: number;
  paymentDate: string | null;
  amountPaid: number;
  paymentMethod: string;
  referenceNumber: string;
  receiptCode?: string | null;
  amountPaidBefore: number;
  amountLeftAfterPayment: number;
  status: 'paid' | 'partial' | 'pending' | 'historical';
  isHistorical: boolean;
  rawInvoiceCode?: string;
  notes?: string | null;
  recordedBy?: string;
}

interface CustomerLedgerTabProps {
  customer: Customer;
}

export function CustomerLedgerTab({ customer }: CustomerLedgerTabProps) {
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [payments, setPayments] = useState<InvoicePayment[]>([]);

  const fetchLedgerData = useCallback(async () => {
    if (!customer?.id) return;
    try {
      setLoading(true);

      const [invRes, payRes] = await Promise.all([
        supabase
          .from('invoices')
          .select(`
            id,
            invoice_code,
            grand_total,
            amount_paid,
            status,
            created_at,
            payment_method,
            job_id,
            jobs (
              id,
              job_code
            )
          `)
          .eq('customer_id', customer.id)
          .not('status', 'in', POSTGREST_NON_COLLECTIBLE_INVOICE_STATUS_LIST)
          .order('created_at', { ascending: false }),

        supabase
          .from('invoice_payments')
          .select(`
            id,
            invoice_id,
            customer_id,
            amount,
            payment_method,
            reference_number,
            receipt_code,
            notes,
            created_at,
            recorded_by,
            users:recorded_by (
              id,
              name
            )
          `)
          .eq('customer_id', customer.id)
          .order('created_at', { ascending: true })
      ]);

      if (invRes.error) throw invRes.error;
      if (payRes.error) throw payRes.error;

      const activeInvoices = ((invRes.data as any[]) || []).filter(
        (inv) => !isInvoiceExcludedFromTotals(inv.status, { excludeDraft: true })
      );
      const activeIds = new Set(activeInvoices.map((inv) => inv.id));
      const activePayments = ((payRes.data as any[]) || []).filter((p) => activeIds.has(p.invoice_id));

      setInvoices(activeInvoices as any);
      setPayments(activePayments as any);
    } catch (err: any) {
      console.error('Error fetching customer ledger:', err);
      showToast(err.message || 'Failed to load customer ledger.', 'error');
    } finally {
      setLoading(false);
    }
  }, [customer?.id, showToast]);

  useEffect(() => {
    fetchLedgerData();

    // Set up real-time subscriptions scoped to this customer
    const channel = supabase
      .channel(`customer-ledger-${customer.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'invoice_payments', filter: `customer_id=eq.${customer.id}` },
        () => fetchLedgerData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'invoices', filter: `customer_id=eq.${customer.id}` },
        () => fetchLedgerData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [customer.id, fetchLedgerData]);

  // Aggregate totals across all active collectible invoices & invoice_payments truth
  const summary = useMemo(() => {
    const activeIds = new Set(invoices.map((inv) => inv.id));
    let totalInvoiced = 0;
    invoices.forEach((inv) => {
      totalInvoiced += Number(inv.grand_total || 0);
    });
    const totalPaid = payments
      .filter((p) => activeIds.has(p.invoice_id))
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    const pendingBalance = Math.max(0, totalInvoiced - totalPaid);

    return {
      totalInvoiced,
      totalPaid,
      pendingBalance,
      invoiceCount: invoices.length,
    };
  }, [invoices, payments]);

  // Build grouped ledger rows per invoice with live-calculated running balance
  const groupedLedger = useMemo(() => {
    return invoices.map((inv) => {
      const invPayments = payments.filter((p) => p.invoice_id === inv.id);
      const grandTotal = Number(inv.grand_total || 0);
      const rows: LedgerInstallmentRow[] = [];

      if (invPayments.length > 0) {
        // Sort chronologically ascending
        const sorted = [...invPayments].sort(
          (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        );

        let runningPaid = 0;
        sorted.forEach((p) => {
          const amt = Number(p.amount || 0);
          const beforePaid = runningPaid;
          runningPaid += amt;
          const leftAfter = Math.max(0, grandTotal - runningPaid);
          const isFull = leftAfter <= 0;

          rows.push({
            rowId: p.id,
            invoiceId: inv.id,
            customerName: customer.name,
            invoiceCode: formatInvoiceCode(inv.invoice_code, inv.created_at) || '—',
            rawInvoiceCode: inv.invoice_code,
            jobCode: (inv.jobs as any)?.job_code || 'Direct Sale',
            totalAmount: grandTotal,
            paymentDate: p.created_at,
            amountPaid: amt,
            amountPaidBefore: beforePaid,
            paymentMethod: p.payment_method,
            referenceNumber: p.reference_number || '—',
            receiptCode: p.receipt_code || null,
            amountLeftAfterPayment: leftAfter,
            status: isFull ? 'paid' : 'partial',
            isHistorical: false,
            notes: p.notes,
            recordedBy: (p.users as any)?.name || (p.users as any)?.full_name || undefined
          });
        });
      } else {
        // No invoice_payments rows recorded yet for this invoice
        const storedPaid = Number(inv.amount_paid || 0);
        if (storedPaid > 0) {
          // Historical pre-ledger invoice
          const leftAfter = Math.max(0, grandTotal - storedPaid);
          rows.push({
            rowId: `legacy-${inv.id}`,
            invoiceId: inv.id,
            customerName: customer.name,
            invoiceCode: formatInvoiceCode(inv.invoice_code, inv.created_at) || '—',
            rawInvoiceCode: inv.invoice_code,
            jobCode: (inv.jobs as any)?.job_code || 'Direct Sale',
            totalAmount: grandTotal,
            paymentDate: inv.created_at,
            amountPaid: storedPaid,
            amountPaidBefore: 0,
            paymentMethod: inv.payment_method || 'Historical Record',
            referenceNumber: '—',
            receiptCode: null,
            amountLeftAfterPayment: leftAfter,
            status: 'historical',
            isHistorical: true,
            notes: 'Legacy pre-ledger lump-sum entry'
          });
        } else {
          // Unpaid invoice
          rows.push({
            rowId: `unpaid-${inv.id}`,
            invoiceId: inv.id,
            customerName: customer.name,
            invoiceCode: formatInvoiceCode(inv.invoice_code, inv.created_at) || '—',
            rawInvoiceCode: inv.invoice_code,
            jobCode: (inv.jobs as any)?.job_code || 'Direct Sale',
            totalAmount: grandTotal,
            paymentDate: null,
            amountPaid: 0,
            amountPaidBefore: 0,
            paymentMethod: '—',
            referenceNumber: '—',
            receiptCode: null,
            amountLeftAfterPayment: grandTotal,
            status: 'pending',
            isHistorical: false,
            notes: 'No payments recorded yet'
          });
        }
      }

      return {
        invoice: inv,
        rows
      };
    });
  }, [invoices, payments, customer.name]);

  const handleExportXLSX = async () => {
    try {
      setExportingXlsx(true);
      const { buildCustomerLedgerWorkbook } = await import('@/lib/customerLedgerExcel');

      const wb = await buildCustomerLedgerWorkbook({
        customer,
        summary: {
          totalInvoiced: summary.totalInvoiced,
          totalPaid: summary.totalPaid,
          pendingBalance: summary.pendingBalance,
        },
        groupedLedger,
      });

      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      const cleanCustomerName = customer.name.replace(/[^a-zA-Z0-9_-]/g, '_');
      const filename = `Customer_Ledger_${cleanCustomerName}_${new Date().toISOString().split('T')[0]}.xlsx`;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.URL.revokeObjectURL(url);

      showToast('Customer ledger exported to XLSX successfully!', 'success');
    } catch (err: any) {
      console.error('Error exporting XLSX:', err);
      showToast(err.message || 'Failed to export XLSX.', 'error');
    } finally {
      setExportingXlsx(false);
    }
  };

  const handlePrintStatement = () => {
    const html = generateCustomerStatementHtml({
      customer,
      invoices: invoices.map((inv) => ({
        id: inv.id,
        invoice_code: inv.invoice_code,
        grand_total: Number(inv.grand_total || 0),
        amount_paid: Number(inv.amount_paid || 0),
        status: inv.status,
        created_at: inv.created_at,
        jobCode: (inv.jobs as any)?.job_code || null,
      })),
      payments,
    });
    printHtmlViaIframe(html);
  };

  const handleReprintReceipt = (row: LedgerInstallmentRow) => {
    const html = generateMoneyReceiptHtml({
      receiptCode: row.receiptCode,
      invoiceCode: row.rawInvoiceCode || row.invoiceCode,
      customerName: row.customerName,
      customerContact: customer.phone || undefined,
      paymentAmount: row.amountPaid,
      paymentMethod: row.paymentMethod,
      paymentReference: row.referenceNumber !== '—' ? row.referenceNumber : undefined,
      paymentNotes: row.notes || undefined,
      grandTotal: row.totalAmount,
      amountPaidBefore: row.amountPaidBefore,
      balanceDueAfter: row.amountLeftAfterPayment,
      paidAt: row.paymentDate,
    });
    printHtmlViaIframe(html);
  };

  const getStatusBadge = (status: LedgerInstallmentRow['status'], isHistorical: boolean) => {
    if (isHistorical) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
          Historical — pre-ledger
        </span>
      );
    }
    switch (status) {
      case 'paid':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            Paid
          </span>
        );
      case 'partial':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            Partial
          </span>
        );
      case 'pending':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            Pending
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner: Financial Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        {/* Total Invoiced */}
        <div className="p-4 rounded-xl border border-admin-border bg-admin-bg-surface flex flex-col justify-between shadow-xs">
          <div>
            <span className="text-xs font-semibold text-admin-text-secondary uppercase tracking-wider flex items-center gap-1.5">
              <FileText size={14} className="text-admin-text-muted" /> Total Invoiced
            </span>
            <div className="text-xl sm:text-2xl font-black text-admin-text-primary mt-2 font-mono tracking-tight truncate">
              {formatCurrency(summary.totalInvoiced)}
            </div>
          </div>
          <div className="text-[11px] text-admin-text-muted mt-2 pt-2 border-t border-admin-border/50">
            Across {summary.invoiceCount} {summary.invoiceCount === 1 ? 'invoice' : 'invoices'}
          </div>
        </div>

        {/* Total Collected */}
        <div className="p-4 rounded-xl border border-admin-border bg-admin-bg-surface flex flex-col justify-between shadow-xs">
          <div>
            <span className="text-xs font-semibold text-emerald-700 uppercase tracking-wider flex items-center gap-1.5">
              <ArrowDownLeft size={14} className="text-emerald-600" /> Total Collected
            </span>
            <div className="text-xl sm:text-2xl font-black text-emerald-700 mt-2 font-mono tracking-tight truncate">
              {formatCurrency(summary.totalPaid)}
            </div>
          </div>
          <div className="text-[11px] text-admin-text-muted mt-2 pt-2 border-t border-admin-border/50">
            Installments & settlements
          </div>
        </div>

        {/* Outstanding Balance */}
        <div className="p-4 rounded-xl border border-admin-border bg-admin-bg-surface flex flex-col justify-between shadow-xs">
          <div>
            <span className="text-xs font-semibold text-rose-700 uppercase tracking-wider flex items-center gap-1.5">
              <AlertCircle size={14} className="text-rose-600" /> Total Outstanding
            </span>
            <div className={`text-xl sm:text-2xl font-black mt-2 font-mono tracking-tight truncate ${summary.pendingBalance > 0 ? 'text-rose-600' : 'text-admin-text-primary'}`}>
              {formatCurrency(summary.pendingBalance)}
            </div>
          </div>
          <div className="text-[11px] text-admin-text-muted mt-2 pt-2 border-t border-admin-border/50">
            {summary.pendingBalance > 0 ? 'Due across pending invoices' : 'All invoices settled'}
          </div>
        </div>
      </div>

      {/* Action and Sub-view bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <div className="flex items-center gap-2">
          <h4 className="text-sm font-bold text-admin-text-primary flex items-center gap-2">
            Running Installment Ledger
            <span className="text-xs font-normal text-admin-text-muted">
              (Live-computed running balance per installment)
            </span>
          </h4>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            onClick={handlePrintStatement}
            disabled={loading}
            className="text-xs"
            leftIcon={<Printer size={13} />}
          >
            Print Statement
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleExportXLSX}
            isLoading={exportingXlsx}
            className="text-xs bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
            leftIcon={<FileSpreadsheet size={13} />}
          >
            Download Ledger (.xlsx)
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={fetchLedgerData}
            isLoading={loading}
            leftIcon={<RefreshCw size={13} />}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* Main Per-Customer Installment Ledger Table */}
      {loading ? (
        <div className="p-8 text-center text-sm text-admin-text-muted flex items-center justify-center gap-2">
          <RefreshCw size={16} className="animate-spin text-admin-accent" />
          Loading customer ledger records...
        </div>
      ) : groupedLedger.length === 0 ? (
        <div className="p-8 text-center border border-dashed border-admin-border rounded-xl bg-admin-bg-surface text-admin-text-muted space-y-2">
          <p className="font-semibold text-admin-text-primary">No Invoices or Ledger Entries Found</p>
          <p className="text-xs">
            This customer currently has no linked invoices or installment records. Invoices generated from repair jobs or counter sales will automatically appear here.
          </p>
        </div>
      ) : (
        <div className="border border-admin-border rounded-xl overflow-hidden bg-admin-bg-surface shadow-xs w-full min-w-0">
          <div className="hidden md:block w-full min-w-0">
            <table className="w-full table-fixed text-left text-xs">
              <thead className="bg-admin-bg-subtle text-admin-text-secondary border-b border-admin-border font-semibold uppercase tracking-wider">
                <tr>
                  <th scope="col" className="px-2.5 py-2.5 w-[14%] hidden xl:table-cell">Customer</th>
                  <th scope="col" className="px-2.5 py-2.5 w-[15%]">Invoice #</th>
                  <th scope="col" className="px-2.5 py-2.5 w-[11%] hidden lg:table-cell">Job #</th>
                  <th scope="col" className="px-2.5 py-2.5 w-[12%] text-right">Total</th>
                  <th scope="col" className="px-2.5 py-2.5 w-[12%]">Paid Date</th>
                  <th scope="col" className="px-2.5 py-2.5 w-[12%] text-right">Paid</th>
                  <th scope="col" className="px-2.5 py-2.5 w-[12%] hidden lg:table-cell">Method</th>
                  <th scope="col" className="px-2.5 py-2.5 w-[12%] hidden xl:table-cell">Ref #</th>
                  <th scope="col" className="px-2.5 py-2.5 w-[12%] text-right">Balance</th>
                  <th scope="col" className="px-2.5 py-2.5 w-[12%] text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-admin-border bg-admin-bg-surface">
                {groupedLedger.map(({ invoice, rows }) => (
                  <React.Fragment key={invoice.id}>
                    {/* Visual Invoice Header Row */}
                    <tr className="bg-slate-50/80 border-t border-b border-admin-border font-semibold text-admin-text-secondary">
                      <td colSpan={10} className="px-3 py-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-admin-text-primary font-bold">
                              {formatInvoiceCode(invoice.invoice_code, invoice.created_at) || 'Invoice'}
                            </span>
                            <span className="text-admin-text-muted">•</span>
                            <span>{formatDate(invoice.created_at)}</span>
                            <span className="text-admin-text-muted">•</span>
                            <span>
                              Total: <strong className="font-mono text-admin-text-primary">{formatCurrency(invoice.grand_total)}</strong>
                            </span>
                          </div>
                          <span className="text-xs font-normal text-admin-text-muted">
                            {rows.length} {rows.length === 1 ? 'entry' : 'installments'}
                          </span>
                        </div>
                      </td>
                    </tr>

                    {/* Individual Installment / Payment Rows */}
                    {rows.map((row) => (
                      <tr
                        key={row.rowId}
                        className={`hover:bg-admin-bg-hover transition-colors ${
                          row.isHistorical ? 'bg-slate-50/40' : ''
                        }`}
                      >
                        <td className="px-2.5 py-2.5 font-medium text-admin-text-primary hidden xl:table-cell truncate" title={row.customerName}>
                          {row.customerName}
                        </td>
                        <td className="px-2.5 py-2.5 font-mono font-semibold text-admin-text-primary truncate" title={row.invoiceCode}>
                          {row.invoiceCode}
                        </td>
                        <td className="px-2.5 py-2.5 font-mono text-admin-text-secondary hidden lg:table-cell truncate">
                          {row.jobCode}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono text-admin-text-secondary truncate">
                          {formatCurrency(row.totalAmount)}
                        </td>
                        <td className="px-2.5 py-2.5 text-admin-text-secondary truncate">
                          {row.paymentDate ? formatDate(row.paymentDate) : <span className="text-admin-text-muted">—</span>}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono font-bold text-emerald-700 truncate">
                          {row.amountPaid > 0 ? (
                            formatCurrency(row.amountPaid)
                          ) : (
                            <span className="text-admin-text-muted font-normal">₹0.00</span>
                          )}
                        </td>
                        <td className="px-2.5 py-2.5 text-admin-text-secondary hidden lg:table-cell truncate">
                          {row.paymentMethod}
                        </td>
                        <td className="px-2.5 py-2.5 font-mono text-admin-text-muted text-xs hidden xl:table-cell truncate" title={row.receiptCode || row.referenceNumber}>
                          {row.receiptCode || row.referenceNumber}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono font-bold truncate">
                          <span className={row.amountLeftAfterPayment > 0 ? 'text-rose-600' : 'text-emerald-700'}>
                            {formatCurrency(row.amountLeftAfterPayment)}
                          </span>
                        </td>
                        <td className="px-2.5 py-2.5 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            {getStatusBadge(row.status, row.isHistorical)}
                            {row.amountPaid > 0 && !row.isHistorical && (
                              <button
                                type="button"
                                onClick={() => handleReprintReceipt(row)}
                                title={row.receiptCode ? `Print Receipt (${row.receiptCode})` : 'Print Money Receipt'}
                                className="p-1 rounded border border-admin-border text-admin-text-secondary hover:text-admin-accent-text hover:border-admin-accent cursor-pointer"
                              >
                                <Printer size={12} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>

          <div className="md:hidden divide-y divide-admin-border">
            {groupedLedger.map(({ invoice, rows }) => (
              <div key={invoice.id} className="p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold border-b border-admin-border/60 pb-1.5">
                  <span className="font-mono text-admin-text-primary">{formatInvoiceCode(invoice.invoice_code, invoice.created_at) || 'Invoice'}</span>
                  <span className="font-mono text-admin-text-primary">{formatCurrency(invoice.grand_total)}</span>
                </div>
                {rows.map((row) => (
                  <div key={row.rowId} className="rounded-lg border border-admin-border/70 p-2.5 space-y-1 text-xs bg-slate-50/40">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-admin-text-primary">{row.invoiceCode}</span>
                      {getStatusBadge(row.status, row.isHistorical)}
                    </div>
                    <div className="flex items-center justify-between text-admin-text-secondary">
                      <span>Paid: <strong className="text-emerald-700 font-mono">{formatCurrency(row.amountPaid)}</strong> ({row.paymentMethod})</span>
                      <span>Left: <strong className={row.amountLeftAfterPayment > 0 ? 'text-rose-600 font-mono' : 'text-emerald-700 font-mono'}>{formatCurrency(row.amountLeftAfterPayment)}</strong></span>
                    </div>
                    <div className="text-[11px] text-admin-text-muted flex items-center justify-between gap-2">
                      <span>{row.paymentDate ? formatDate(row.paymentDate) : '—'}{row.receiptCode ? ` · ${row.receiptCode}` : ''}</span>
                      {row.amountPaid > 0 && !row.isHistorical ? (
                        <button
                          type="button"
                          onClick={() => handleReprintReceipt(row)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-admin-accent-text hover:underline cursor-pointer"
                        >
                          <Printer size={11} />
                          Receipt
                        </button>
                      ) : (
                        <span>{row.referenceNumber !== '—' ? `Ref: ${row.referenceNumber}` : ''}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
