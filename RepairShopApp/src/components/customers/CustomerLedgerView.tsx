import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Platform,
} from 'react-native';
import {
  RefreshCw,
  FileText,
  Download,
  Printer,
} from 'lucide-react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as Print from 'expo-print';
import { printHtmlOnWeb } from '../../lib/invoiceService';
import { AppPressable } from '../common/AppPressable';
import { supabase } from '../../lib/supabase';
import { colors, spacing, typography, radius, shadow } from '../../tokens';
import {
  Customer,
  formatCurrency,
  formatInvoiceCode,
  generateMoneyReceiptHtml,
  generateCustomerStatementHtml,
  isInvoiceExcludedFromTotals,
  POSTGREST_NON_COLLECTIBLE_INVOICE_STATUS_LIST,
} from '@repairshop/shared';
import { useToast } from '../../context/ToastContext';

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
}

interface CustomerLedgerViewProps {
  customer: Customer;
}

export default function CustomerLedgerView({ customer }: CustomerLedgerViewProps) {
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [payments, setPayments] = useState<InvoicePayment[]>([]);

  const formatDate = (dateStr: string | null | undefined) => {
    if (!dateStr) return '—';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return dateStr;
    }
  };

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
          .select('*')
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
      console.error('Error fetching mobile customer ledger:', err);
      showToast({ title: 'Error', message: err.message || 'Failed to load ledger.', type: 'error' });
    } finally {
      setLoading(false);
    }
  }, [customer?.id, showToast]);

  useEffect(() => {
    fetchLedgerData();

    // Scoped real-time subscription for mobile
    const channel = supabase
      .channel(`mobile-customer-ledger-${customer.id}`)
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

  // Summary figures derived from active collectible invoices & invoice_payments truth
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

  // Grouped ledger installments
  const groupedLedger = useMemo(() => {
    return invoices.map((inv) => {
      const invPayments = payments.filter((p) => p.invoice_id === inv.id);
      const grandTotal = Number(inv.grand_total || 0);
      const rows: LedgerInstallmentRow[] = [];

      if (invPayments.length > 0) {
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
            notes: p.notes
          });
        });
      } else {
        const storedPaid = Number(inv.amount_paid || 0);
        if (storedPaid > 0) {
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

  // Mobile: Call Edge Function to generate XLSX and share via expo-sharing
  const handleDownloadLedgerXLSX = async () => {
    try {
      setExportingXlsx(true);

      const { data, error } = await supabase.functions.invoke('export-customer-ledger', {
        body: { customer_id: customer.id }
      });

      if (error) throw error;
      if (!data?.success || !data?.base64) {
        throw new Error(data?.error || 'Failed to generate ledger spreadsheet.');
      }

      const cleanCustomerName = customer.name.replace(/[^a-zA-Z0-9_-]/g, '_');
      const filename = data.filename || `Customer_Ledger_${cleanCustomerName}_${new Date().toISOString().split('T')[0]}.xlsx`;

      if (Platform.OS === 'web') {
        const binaryStr = typeof window !== 'undefined' ? window.atob(data.base64) : '';
        const bytes = new Uint8Array(binaryStr.length);
        for (let i = 0; i < binaryStr.length; i++) {
          bytes[i] = binaryStr.charCodeAt(i);
        }
        const blob = new Blob([bytes], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast({ title: 'Export Complete', message: `Downloaded ${filename}`, type: 'success' });
        return;
      }

      const fileUri = `${FileSystem.cacheDirectory}${filename}`;

      await FileSystem.writeAsStringAsync(fileUri, data.base64, {
        encoding: FileSystem.EncodingType.Base64,
      });

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          dialogTitle: `Share Customer Ledger - ${customer.name}`,
          UTI: 'com.microsoft.excel.xlsx'
        });
      } else {
        showToast({ title: 'Export Complete', message: `Saved file: ${filename}`, type: 'success' });
      }
    } catch (err: any) {
      console.error('Error downloading customer ledger XLSX on mobile:', err);
      showToast({ title: 'Export Failed', message: err.message || 'Failed to generate XLSX.', type: 'error' });
    } finally {
      setExportingXlsx(false);
    }
  };

  const handlePrintStatement = async () => {
    try {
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
      if (Platform.OS === 'web') {
        await printHtmlOnWeb(html);
      } else {
        await Print.printAsync({ html });
      }
    } catch (err: any) {
      showToast({
        title: 'Print Failed',
        message: err?.message || 'Could not print customer statement.',
        type: 'error',
      });
    }
  };

  const handleReprintReceipt = async (row: LedgerInstallmentRow) => {
    try {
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
      if (Platform.OS === 'web') {
        await printHtmlOnWeb(html);
      } else {
        await Print.printAsync({ html });
      }
    } catch (err: any) {
      showToast({
        title: 'Print Failed',
        message: err?.message || 'Could not print money receipt.',
        type: 'error',
      });
    }
  };

  const renderStatusBadge = (status: LedgerInstallmentRow['status'], isHistorical: boolean) => {
    if (isHistorical) {
      return (
        <View style={[styles.badgeBase, styles.badgeHistorical]}>
          <Text style={styles.badgeTextHistorical}>Historical</Text>
        </View>
      );
    }
    switch (status) {
      case 'paid':
        return (
          <View style={[styles.badgeBase, styles.badgePaid]}>
            <Text style={styles.badgeTextPaid}>Paid</Text>
          </View>
        );
      case 'partial':
        return (
          <View style={[styles.badgeBase, styles.badgePartial]}>
            <Text style={styles.badgeTextPartial}>Partial</Text>
          </View>
        );
      case 'pending':
        return (
          <View style={[styles.badgeBase, styles.badgePending]}>
            <Text style={styles.badgeTextPending}>Pending</Text>
          </View>
        );
    }
  };

  return (
    <View style={styles.container}>
      {/* Summary Row */}
      <View style={styles.summaryRow}>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Total Invoiced</Text>
          <Text style={styles.summaryValue}>{formatCurrency(summary.totalInvoiced)}</Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={[styles.summaryLabel, { color: colors.success }]}>Collected</Text>
          <Text style={[styles.summaryValue, { color: colors.success }]}>{formatCurrency(summary.totalPaid)}</Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={[styles.summaryLabel, { color: summary.pendingBalance > 0 ? colors.error : colors.textSecondary }]}>
            Pending Due
          </Text>
          <Text style={[styles.summaryValue, { color: summary.pendingBalance > 0 ? colors.error : colors.textPrimary }]}>
            {formatCurrency(summary.pendingBalance)}
          </Text>
        </View>
      </View>

      {/* Installment Breakdown Header */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Invoice & Installment Ledger</Text>
        <View style={styles.sectionHeaderRight}>
          <AppPressable
            onPress={handlePrintStatement}
            disabled={loading}
            style={styles.statementBtn}
          >
            <Printer size={13} color={colors.primary} />
            <Text style={styles.statementBtnText}>Statement</Text>
          </AppPressable>

          <AppPressable 
            onPress={handleDownloadLedgerXLSX} 
            disabled={exportingXlsx}
            style={styles.exportBtn}
          >
            {exportingXlsx ? (
              <ActivityIndicator size="small" color={colors.success} />
            ) : (
              <>
                <Download size={13} color={colors.success} />
                <Text style={styles.exportBtnText}>Export XLSX</Text>
              </>
            )}
          </AppPressable>

          <AppPressable onPress={fetchLedgerData} style={styles.refreshBtn}>
            <RefreshCw size={13} color={colors.textSecondary} />
            <Text style={styles.refreshBtnText}>Refresh</Text>
          </AppPressable>
        </View>
      </View>

      {/* Loading or Ledger List */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.loadingText}>Loading ledger records...</Text>
        </View>
      ) : groupedLedger.length === 0 ? (
        <View style={styles.emptyContainer}>
          <FileText size={32} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>No Invoices Found</Text>
          <Text style={styles.emptySubtext}>
            Invoices and installment payments for {customer.name} will appear here.
          </Text>
        </View>
      ) : (
        <View style={styles.ledgerList}>
          {groupedLedger.map(({ invoice, rows }) => (
            <View key={invoice.id} style={styles.invoiceGroupCard}>
              {/* Invoice Header */}
              <View style={styles.invoiceGroupHeader}>
                <View>
                  <View style={styles.invoiceCodeRow}>
                    <Text style={styles.invoiceCodeText}>{formatInvoiceCode(invoice.invoice_code, invoice.created_at) || 'Invoice'}</Text>
                    <Text style={styles.invoiceDateText}>• {formatDate(invoice.created_at)}</Text>
                  </View>
                  <Text style={styles.invoiceJobText}>
                    {(invoice.jobs as any)?.job_code ? `Job: ${(invoice.jobs as any).job_code}` : 'Direct Sale'}
                  </Text>
                </View>
                <View style={styles.invoiceGroupRight}>
                  <Text style={styles.invoiceTotalLabel}>Grand Total</Text>
                  <Text style={styles.invoiceTotalAmount}>{formatCurrency(invoice.grand_total)}</Text>
                </View>
              </View>

              {/* Installment Rows */}
              <View style={styles.installmentsContainer}>
                {rows.map((row, idx) => (
                  <View 
                    key={row.rowId} 
                    style={[
                      styles.installmentRow,
                      idx < rows.length - 1 && styles.installmentBorder,
                      row.isHistorical && styles.historicalRow
                    ]}
                  >
                    <View style={styles.installmentTop}>
                      <View style={styles.installmentMeta}>
                        <Text style={styles.installmentDate}>
                          {row.paymentDate ? formatDate(row.paymentDate) : 'Unpaid Entry'}
                        </Text>
                        <Text style={styles.installmentMethod}>
                          {row.paymentMethod}
                          {row.receiptCode ? ` • ${row.receiptCode}` : ''}
                          {row.referenceNumber !== '—' ? ` (${row.referenceNumber})` : ''}
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        {renderStatusBadge(row.status, row.isHistorical)}
                        {row.amountPaid > 0 && !row.isHistorical && (
                          <AppPressable
                            onPress={() => handleReprintReceipt(row)}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 4,
                              paddingHorizontal: 8,
                              paddingVertical: 4,
                              borderRadius: radius.sm,
                              borderWidth: 1,
                              borderColor: colors.border,
                              backgroundColor: colors.surface,
                            }}
                          >
                            <Printer size={11} color={colors.primary} />
                            <Text style={{ fontSize: 10, fontWeight: '700', color: colors.primary }}>Receipt</Text>
                          </AppPressable>
                        )}
                      </View>
                    </View>

                    <View style={styles.installmentFinancials}>
                      <View>
                        <Text style={styles.financialLabel}>Paid (Installment)</Text>
                        <Text style={styles.paidAmountText}>{formatCurrency(row.amountPaid)}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={styles.financialLabel}>Amount Left After</Text>
                        <Text style={[
                          styles.amountLeftText,
                          row.amountLeftAfterPayment > 0 ? styles.amountLeftPending : styles.amountLeftZero
                        ]}>
                          {formatCurrency(row.amountLeftAfterPayment)}
                        </Text>
                      </View>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: spacing.sm,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  summaryLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textSecondary,
    textTransform: 'uppercase',
  },
  summaryValue: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textPrimary,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  sectionHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.successBg,
    borderColor: colors.successBorder,
    borderWidth: 1,
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
  },
  exportBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.success,
  },
  statementBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.accentSubtle,
    borderColor: colors.primary,
    borderWidth: 1,
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
  },
  statementBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  refreshBtnText: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  loadingContainer: {
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
  },
  loadingText: {
    fontSize: 12,
    color: colors.textMuted,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: spacing.sm,
  },
  emptySubtext: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 4,
  },
  ledgerList: {
    gap: spacing.md,
  },
  invoiceGroupCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    overflow: 'hidden',
    ...shadow.card,
  },
  invoiceGroupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.background,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  invoiceCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  invoiceCodeText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  invoiceDateText: {
    fontSize: 11,
    color: colors.textMuted,
  },
  invoiceJobText: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  invoiceGroupRight: {
    alignItems: 'flex-end',
  },
  invoiceTotalLabel: {
    fontSize: 9,
    fontWeight: '600',
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  invoiceTotalAmount: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textPrimary,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  installmentsContainer: {
    paddingHorizontal: spacing.md,
  },
  installmentRow: {
    paddingVertical: spacing.sm,
  },
  installmentBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderSubtle,
  },
  historicalRow: {
    backgroundColor: colors.background,
  },
  installmentTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  installmentMeta: {
    flex: 1,
  },
  installmentDate: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  installmentMethod: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 1,
  },
  installmentFinancials: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.background,
    padding: spacing.xs,
    borderRadius: radius.sm,
  },
  financialLabel: {
    fontSize: 9,
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  paidAmountText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.success,
    fontVariant: ['tabular-nums'],
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginTop: 1,
  },
  amountLeftText: {
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginTop: 1,
  },
  amountLeftPending: {
    color: colors.error,
  },
  amountLeftZero: {
    color: colors.success,
  },
  badgeBase: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  badgePaid: {
    backgroundColor: colors.successBg,
  },
  badgeTextPaid: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.success,
  },
  badgePartial: {
    backgroundColor: colors.warningBg,
  },
  badgeTextPartial: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.warning,
  },
  badgePending: {
    backgroundColor: colors.errorBg,
  },
  badgeTextPending: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.error,
  },
  badgeHistorical: {
    backgroundColor: colors.backgroundAlt,
  },
  badgeTextHistorical: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textSecondary,
  },
});
