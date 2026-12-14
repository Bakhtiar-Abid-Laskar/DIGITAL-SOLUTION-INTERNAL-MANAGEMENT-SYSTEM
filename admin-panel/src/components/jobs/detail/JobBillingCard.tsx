"use client";
import React, { useState, useEffect, useMemo } from 'react';
import { Card } from "@/components/common/Card";
import { Button } from "@/components/common/Button";
import { Input } from "@/components/common/Input";
import { Save, Printer, Wrench, Package, Hash, Tag, MessageCircle, AlertCircle, Plus, Trash2 } from "lucide-react";
import { formatCurrency, formatInvoiceCode, formatSignedCurrency, buildWhatsAppLink, buildWhatsAppMessage, WhatsAppEventType, calculateBillingTotals, forwardCalcLine, reverseCalcLineFromTotal, recalcBill, reverseCalcBillFromGrandTotal, LineItem, DiscountType, sanitizeNumericDraft, parseNumericDraft, resolveTaxPercent, normalizeNumericBlur, createExtraServiceLine, isServiceChargeInvoiceItem, POSTGREST_EXCLUDED_INVOICE_STATUS_LIST, deriveInvoiceStatus } from '@repairshop/shared';
import { supabase } from "@/lib/supabase";
import { useToast } from "@/components/common/ToastProvider";
import { PaymentRecordingBox } from "@/components/billing/PaymentRecordingBox";
import { openInvoicePrint } from "@/lib/invoiceClient";
import { PrintProgressModal, PrintProgressState } from "@/components/common/PrintProgressModal";
import { SerialSelectionDropdown } from "@/components/inventory/SerialSelectionDropdown";

interface JobBillingCardProps {
  jobId: string;
  job: any;
  jobCode: string;
  materials: any[];
  billing: any;
  billingForm: {
    labour_charge: number;
    tax_percent: number;
    discount: number;
    is_paid: boolean;
  };
  billingSaving: boolean;
  onUpdateBillingForm: (payload: Partial<JobBillingCardProps['billingForm']>) => void;
  onSetBillingSaving: (saving: boolean) => void;
  onUpdateBilling: (billing: any) => void;
  setConfirmModal: (modal: any) => void;
}

interface AdminItemizedLine {
  id: string;
  item_name: string;
  quantity: number;
  quantity_input?: string;
  unit_price: number;
  price_input?: string;
  tax_percent: number;
  tax_percent_input?: string;
  hsn_code?: string | null;
  serial_number?: string | null;
  product_id?: string | null;
  is_labour?: boolean;
  line_total_input?: string;
  is_rate_auto_derived?: boolean;
  selected_serial_ids?: string[];
  selected_serial_numbers?: string[];
}

export function JobBillingCard({
  jobId, job, jobCode, materials, billing, billingForm, billingSaving,
  onUpdateBillingForm, onSetBillingSaving, onUpdateBilling, setConfirmModal
}: JobBillingCardProps) {
  const { showToast } = useToast();
  const [printState, setPrintState] = useState<PrintProgressState | null>(null);
  const [sendingWhatsApp, setSendingWhatsApp] = useState(false);

  // Line items state
  const [lines, setLines] = useState<AdminItemizedLine[]>([]);
  const [discountType, setDiscountType] = useState<DiscountType>('flat');
  const [discountInput, setDiscountInput] = useState<string>('');

  // Initialize or synchronize discount & line items
  useEffect(() => {
    if (billing) {
      const nextType: DiscountType = billing.discount_type === 'percent' ? 'percent' : 'flat';
      const nextVal = Number(billing.discount_value ?? billing.discount ?? 0);
      setDiscountType(nextType);
      setDiscountInput(nextVal > 0 ? String(nextVal) : '');
    } else {
      setDiscountType('flat');
      setDiscountInput('');
    }
    if (billing?.invoice_items && billing.invoice_items.length > 0) {
      const loaded: AdminItemizedLine[] = billing.invoice_items.map((it: any) => {
        const qtyVal = Number(it.quantity) || 1;
        const priceVal = Number(it.selling_rate) || 0;
        const taxVal = it.tax_percent !== undefined && it.tax_percent !== null
          ? resolveTaxPercent(it.tax_percent, 18)
          : resolveTaxPercent(Number(it.cgst_rate || 0) + Number(it.sgst_rate || 0) || Number(it.igst_rate || 0), 18);
        return {
          id: it.id,
          item_name: it.item_name,
          quantity: qtyVal,
          quantity_input: String(qtyVal),
          unit_price: priceVal,
          price_input: String(priceVal),
          tax_percent: taxVal,
          tax_percent_input: String(taxVal),
          hsn_code: it.hsn_code || null,
          serial_number: it.serial_number || null,
          product_id: it.product_id || null,
          is_labour: isServiceChargeInvoiceItem(it, job?.job_type_ref?.title, materials),
        };
      });
      setLines(loaded);
    } else {
      // Build default lines from materials + linked service charge
      const defLines: AdminItemizedLine[] = materials.map(m => {
        const qtyVal = Number(m.quantity) || 1;
        const priceVal = Number(m.unit_cost) || 0;
        return {
          id: m.id,
          item_name: m.material_name,
          quantity: qtyVal,
          quantity_input: String(qtyVal),
          unit_price: priceVal,
          price_input: priceVal > 0 ? String(priceVal) : '',
          tax_percent: 18,
          tax_percent_input: '18',
          hsn_code: m.product?.hsn_sac || null,
          serial_number: m.serial_number || null,
          selected_serial_numbers: m.serial_number ? [m.serial_number] : [],
          product_id: m.product_id || null,
          is_labour: false,
        };
      });

      const serviceCharge = Number(job?.job_type_ref?.customer_charge_amount) || 0;
      const serviceTitle = job?.job_type_ref?.title || 'Service / Labour Charge';
      if (serviceCharge > 0 || defLines.length === 0) {
        defLines.push({
          id: 'admin-service-line',
          item_name: serviceTitle,
          quantity: 1,
          quantity_input: '1',
          unit_price: serviceCharge,
          price_input: serviceCharge > 0 ? String(serviceCharge) : '',
          tax_percent: 18,
          tax_percent_input: '18',
          is_labour: true,
        });
      }
      setLines(defLines);
    }
  }, [billing, materials, job]);

  const updateLine = (id: string, updates: Partial<AdminItemizedLine>) => {
    setLines(prev => prev.map(l => (l.id === id ? { ...l, ...updates } : l)));
  };

  const handleAddServiceLine = () => {
    setLines(prev => [...prev, createExtraServiceLine('extra-service', 'Service Charge')]);
  };

  const handleRemoveLine = (id: string) => {
    setLines(prev => (prev.length <= 1 ? prev : prev.filter(l => l.id !== id)));
  };

  const [grandTotalInput, setGrandTotalInput] = useState<string | null>(null);

  const handleGrandTotalChange = (newGrandTotal: number, isBlur = false) => {
    const lineItems: LineItem[] = lines.map(l => ({
      id: l.id,
      qty: Math.max(1, parseNumericDraft(l.quantity_input ?? l.quantity, 1)),
      rate: parseNumericDraft(l.price_input ?? l.unit_price, 0),
      taxPct: resolveTaxPercent(l.tax_percent_input ?? l.tax_percent, 18),
    }));

    const result = reverseCalcBillFromGrandTotal(lineItems, newGrandTotal, 'intra_state');

    setLines(prev =>
      prev.map(l => {
        const scaled = result.items.find(it => it.id === l.id);
        if (!scaled) return l;
        return {
          ...l,
          unit_price: scaled.rate,
          price_input: String(scaled.rate),
          line_total_input: isBlur ? scaled.lineTotal.toFixed(2) : (l.line_total_input || scaled.lineTotal.toFixed(2)),
          is_rate_auto_derived: true,
        };
      })
    );
  };

  const handleLineTotalChange = (id: string, valStr: string) => {
    const targetLine = lines.find(l => l.id === id);
    if (!targetLine) return;
    const parsed = parseFloat(valStr);
    if (valStr === "" || isNaN(parsed)) {
      updateLine(id, { line_total_input: valStr });
      return;
    }
    const targetTotal = Math.max(0, parsed);
    const res = reverseCalcLineFromTotal(
      {
        id,
        qty: Math.max(1, parseNumericDraft(targetLine.quantity_input ?? targetLine.quantity, 1)),
        rate: parseNumericDraft(targetLine.price_input ?? targetLine.unit_price, 0),
        taxPct: resolveTaxPercent(targetLine.tax_percent_input ?? targetLine.tax_percent, 18),
      },
      targetTotal
    );
    updateLine(id, {
      line_total_input: valStr,
      unit_price: res.rate,
      price_input: String(res.rate),
      is_rate_auto_derived: true,
    });
  };

  const handleLineTotalBlur = (id: string) => {
    const targetLine = lines.find(l => l.id === id);
    if (!targetLine || targetLine.line_total_input === undefined) return;
    const parsed = parseFloat(targetLine.line_total_input);
    if (!isNaN(parsed) && parsed >= 0) {
      const res = reverseCalcLineFromTotal(
        {
          id,
          qty: Math.max(1, parseNumericDraft(targetLine.quantity_input ?? targetLine.quantity, 1)),
          rate: parseNumericDraft(targetLine.price_input ?? targetLine.unit_price, 0),
          taxPct: resolveTaxPercent(targetLine.tax_percent_input ?? targetLine.tax_percent, 18),
        },
        parsed
      );
      updateLine(id, {
        unit_price: res.rate,
        price_input: String(res.rate),
        line_total_input: res.lineTotal.toFixed(2),
        is_rate_auto_derived: true,
      });
    }
  };

  const discountValueParsed = Math.max(0, parseNumericDraft(discountInput, 0));
  const billingTotals = useMemo(
    () => calculateBillingTotals({ items: lines, discount: discountValueParsed, discountType }),
    [lines, discountValueParsed, discountType]
  );
  const subtotal = billingTotals.subtotal;
  const discountAmount = billingTotals.discount;
  const totalTax = billingTotals.taxAmount;
  const grandTotalPreview = billingTotals.grandTotal;

  const executeSaveBilling = async (isRevision = false) => {
    for (const line of lines) {
      if (!line.item_name.trim()) {
        showToast('Please enter a description for every line item.', 'error');
        return;
      }
      const qtyDraft = line.quantity_input ?? String(line.quantity);
      const qtyVal = parseNumericDraft(qtyDraft, 0);
      if (qtyDraft.trim() === '' || qtyVal <= 0) {
        showToast(`Quantity for "${line.item_name || 'line item'}" must be greater than 0.`, 'error');
        return;
      }
      const priceDraft = line.price_input ?? String(line.unit_price);
      const priceVal = parseNumericDraft(priceDraft, -1);
      if (priceDraft.trim() === '' || priceVal < 0) {
        showToast(`Price for "${line.item_name || 'line item'}" is required and cannot be negative.`, 'error');
        return;
      }
    }

    onSetBillingSaving(true);
    try {
      const itemsToBill = lines.map(line => ({
        product_id: line.product_id || null,
        item_name: line.item_name,
        quantity: parseNumericDraft(line.quantity_input ?? line.quantity, 1),
        unit_price: parseNumericDraft(line.price_input ?? line.unit_price, 0),
        selling_rate: parseNumericDraft(line.price_input ?? line.unit_price, 0),
        selling_amount:
          parseNumericDraft(line.quantity_input ?? line.quantity, 1) *
          parseNumericDraft(line.price_input ?? line.unit_price, 0),
        tax_percent: resolveTaxPercent(line.tax_percent_input ?? line.tax_percent, 18),
        hsn_code: line.hsn_code || null,
        serial_number: line.serial_number || null,
      }));

      let createdInvoiceId: string | null = null;
      if (isRevision && billing?.id) {
        // Issue revised invoice atomically via create_revised_invoice RPC
        const { data: revData, error: revError } = await supabase.rpc('create_revised_invoice', {
          p_original_invoice_id: billing.id,
          p_items: itemsToBill,
          p_discount: discountAmount,
          p_discount_type: discountType,
          p_discount_value: discountValueParsed,
          p_payment_method: 'Cash',
          p_notes: `Revision for job ${jobCode}`,
        });
        if (revError) throw new Error(revError.message);
        createdInvoiceId = revData?.new_invoice_id || null;
      } else if (!billing?.id) {
        // Resolve or create the customer record so create_invoice gets a valid customer_id
        let customerId: string | null = job?.customer_id || null;
        if (!customerId && job?.customer_name) {
          const { data: custData } = await supabase.rpc('find_or_create_customer', {
            p_customer_id: null,
            p_name: job.customer_name,
            p_phone: job.customer_contact || null,
            p_email: job.customer_email || null,
            p_gstin: job.customer_gstin || null,
            p_address: job.customer_address || job.customer?.address || null,
            p_created_via: 'job',
            p_user_id: null,
          });
          if (custData?.id) customerId = custData.id;
        }
        if (!customerId) throw new Error('Could not resolve customer. Please ensure a customer record exists before saving billing.');

        const { data, error } = await supabase.rpc('create_invoice', {
          p_customer_name: job?.customer_name || 'Walk-in',
          p_customer_id: customerId,
          p_customer_contact: job?.customer_contact || null,
          p_customer_email: job?.customer_email || null,
          p_customer_gstin: job?.customer_gstin || null,
          p_customer_address: job?.customer_address || job?.customer?.address || null,
          p_items: itemsToBill,
          p_discount: discountAmount,
          p_discount_type: discountType,
          p_discount_value: discountValueParsed,
          p_payment_method: 'Cash',
          p_status: billingForm.is_paid ? 'paid' : 'unpaid',
          p_job_id: jobId,
        });
        if (error) throw new Error(error.message);
        createdInvoiceId = data?.invoice_id || null;
      } else {
        // FIXED (F-JOB-04 / F-BIL-03): Invoice edit now goes through the
        // update_invoice() RPC, which atomically reverses old inventory
        // deductions, deletes old items, inserts new items, re-applies
        // inventory deductions, and updates the invoice header.
        // Previously this was 3 raw client mutations that bypassed all
        // inventory and ledger side-effects.

        // Resolve customer_id for the update call (same logic as create path)
        let editCustomerId: string | null = job?.customer_id || null;
        if (!editCustomerId && job?.customer_name) {
          const { data: custData } = await supabase.rpc('find_or_create_customer', {
            p_customer_id: null,
            p_name: job.customer_name,
            p_phone: job.customer_contact || null,
            p_email: job.customer_email || null,
            p_gstin: job.customer_gstin || null,
            p_address: job.customer_address || job.customer?.address || null,
            p_created_via: 'job',
            p_user_id: null,
          });
          if (custData?.id) editCustomerId = custData.id;
        }
        if (!editCustomerId) throw new Error('Could not resolve customer. Please ensure a customer record exists before saving billing.');

        const { data: updateData, error: updateError } = await supabase.rpc('update_invoice', {
          p_invoice_id: billing.id,
          p_customer_name: job?.customer_name || 'Walk-in',
          p_customer_id: editCustomerId,
          p_customer_contact: job?.customer_contact || null,
          p_customer_email: job?.customer_email || null,
          p_customer_gstin: job?.customer_gstin || null,
          p_customer_address: job?.customer_address || job?.customer?.address || null,
          p_items: itemsToBill,
          p_discount: discountAmount,
          p_discount_type: discountType,
          p_discount_value: discountValueParsed,
          p_payment_method: billing?.payment_method || 'Cash',
          p_status: deriveInvoiceStatus({
            status: billingForm.is_paid ? 'paid' : (billing?.status === 'draft' ? 'unpaid' : billing?.status || 'unpaid'),
            amountPaid: billingForm.is_paid ? grandTotalPreview : Number(billing?.amount_paid || 0),
            grandTotal: grandTotalPreview,
          }),
        });
        if (updateError) throw new Error(updateError.message);
        void updateData; // grand_total / status returned but not used here; UI re-fetches below
      }


      // Claim serial numbers if any parts selected tracked units
      const serialClaims = lines
        .map((l, idx) => ({
          line_index: idx,
          product_id: l.product_id || null,
          serial_ids: l.selected_serial_ids || [],
        }))
        .filter((c) => c.serial_ids.length > 0);

      const resolvedInvoiceId = billing?.id || createdInvoiceId;
      if (serialClaims.length > 0 && resolvedInvoiceId) {
        try {
          await supabase.rpc('claim_invoice_serials', {
            p_invoice_id: resolvedInvoiceId,
            p_claims: serialClaims,
          });
        } catch (cErr: any) {
          console.warn('Job billing serial claim warning:', cErr);
        }
      }

      const { data: updatedInvoice } = await supabase
        .from('invoices')
        .select('*, invoice_items(*)')
        .eq('job_id', jobId)
        .not('status', 'in', POSTGREST_EXCLUDED_INVOICE_STATUS_LIST)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (updatedInvoice) onUpdateBilling(updatedInvoice);
      showToast('Billing saved successfully', 'success');
    } catch (err: any) {
      let errMsg = err?.message || 'Failed to save billing.';
      if (errMsg.includes('PAID_INVOICE_LOCKED') || errMsg.includes('immutable')) {
        errMsg = 'This invoice is paid and finalized. Line items cannot be modified for accounting compliance.';
      }
      showToast(errMsg, "error");
    } finally {
      onSetBillingSaving(false);
    }
  };

  const handleSaveBilling = () => {
    const isPaid = billing?.status === 'paid';

    setConfirmModal({
      isOpen: true,
      title: isPaid ? 'Issue Revised Invoice?' : 'Confirm Billing Statement',
      message: isPaid
        ? `This invoice is paid and finalized. Saving changes will issue a revised invoice (e.g. ${formatInvoiceCode(billing.invoice_code, billing.created_at)}-R1) and mark the original invoice as amended. Grand Total: ${formatCurrency(grandTotalPreview)}. Continue?`
        : `Save itemized billing for job ${jobCode}? Grand Total: ${formatCurrency(grandTotalPreview)}.`,
      isDestructive: false,
      onConfirm: async () => {
        setConfirmModal(null);
        await executeSaveBilling(isPaid);
      }
    });
  };

  const handlePrint = async () => {
    setPrintState({ isOpen: true, percent: 15, message: 'Preparing invoice...' });

    try {
      const inlineItems = lines.map((line, idx) => {
        const qty = Number(line.quantity) || 1;
        const rate = Number(line.unit_price) || 0;
        return {
          sn: idx + 1,
          description: line.item_name || 'Item',
          hsnCode: line.hsn_code || undefined,
          taxPercent: Number(line.tax_percent) || 18,
          serialNumber: line.serial_number || undefined,
          qty,
          rate,
          amount: qty * rate,
        };
      });

      const inlineInvoiceData = {
        invoiceNo: billing?.invoice_code ? formatInvoiceCode(billing.invoice_code, billing.created_at) : (jobCode || 'INV'),
        invoiceDate: billing?.created_at || job?.created_at || new Date().toISOString(),
        customerName: job?.customer_name || 'Walk-in Customer',
        customerAddress: job?.customer_address || job?.customer?.address || '—',
        customerPhone: job?.customer_contact || '—',
        customerEmail: job?.customer_email || '',
        customerGstin: job?.customer_gstin || undefined,
        deviceSerialNumber: job?.serial_number || undefined,
        items: inlineItems,
        totals: {
          subtotal: subtotal,
          discount: discountAmount,
          tax: totalTax,
          roundOff: billing?.round_off !== undefined && billing?.round_off !== null ? Number(billing.round_off) : billingTotals.roundOff,
          total: grandTotalPreview,
        },
      };

      await openInvoicePrint(
        {
          docType: (billing?.id ? 'final' : 'receipt') as 'final' | 'receipt',
          jobId: jobId,
          invoiceId: billing?.id || undefined,
          inline: inlineInvoiceData,
        },
        (percent, message) => {
          setPrintState({ isOpen: true, percent, message });
        }
      );

      setPrintState({ isOpen: true, percent: 100, message: 'Print dialog opened', isComplete: true });
      setTimeout(() => setPrintState(null), 1200);
    } catch (e: any) {
      setPrintState(null);
      showToast(e.message || 'Failed to generate invoice', 'error');
    }
  };

  const handleSendWhatsAppInvoice = async () => {
    if (!job?.customer_contact) {
      showToast('No customer contact number available', 'error');
      return;
    }
    setSendingWhatsApp(true);
    const finalRoundOff = billing?.round_off !== undefined && billing?.round_off !== null
      ? Number(billing.round_off)
      : (billingTotals.roundOff ?? 0);
    const amountPaid = billing?.amount_paid !== undefined && billing?.amount_paid !== null
      ? Number(billing.amount_paid)
      : (billingForm.is_paid ? grandTotalPreview : 0);
    const balanceDue = billing?.balance !== undefined
      ? Math.max(0, Number(billing.balance))
      : Math.max(0, grandTotalPreview - amountPaid);
    const invCode = billing?.invoice_code ? formatInvoiceCode(billing.invoice_code, billing.created_at) : job.job_code;

    const invoicePayload = {
      customerName: job.customer_name,
      invoiceCode: invCode,
      jobCode: job.job_code,
      invoiceDate: billing?.created_at || job?.created_at || new Date().toISOString(),
      subtotal,
      taxAmount: totalTax,
      roundOff: finalRoundOff,
      grandTotal: grandTotalPreview,
      amountPaid,
      balanceDue,
    };

    const msg = buildWhatsAppMessage(WhatsAppEventType.INVOICE_READY, invoicePayload);

    try {
      showToast('Sending WhatsApp invoice...', 'info');
      const { data, error } = await supabase.functions.invoke('notify-on-finance-event', {
        body: {
          action: 'SEND_INVOICE_PDF',
          phone: job.customer_contact,
          ...invoicePayload,
          jobId: jobId,
        }
      });

      if (!error && data?.success) {
        showToast('WhatsApp invoice sent successfully!', 'success');
      } else {
        const url = buildWhatsAppLink(job.customer_contact, msg);
        if (url) {
          window.open(url, '_blank', 'noopener,noreferrer');
          showToast('Opened WhatsApp chat draft', 'info');
        } else {
          showToast('Invalid customer contact number for WhatsApp', 'error');
        }
      }
    } catch {
      const url = buildWhatsAppLink(job.customer_contact, msg);
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    } finally {
      setSendingWhatsApp(false);
    }
  };

  return (
    <>
      <Card>
        <div className="p-6 border-b border-admin-border">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold leading-none tracking-tight">Itemized Billing</h3>
            {job?.serial_number && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold bg-blue-500/10 text-blue-400 px-2.5 py-1 rounded-full border border-blue-500/20">
                <Hash size={12} />
                S/N: {job.serial_number}
              </span>
            )}
          </div>
        </div>

        <div className="p-6 space-y-5">
          {/* Itemized Line Items Table */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-admin-text-secondary uppercase tracking-wider">
                Line Items & Charges
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddServiceLine}
                leftIcon={<Plus size={14} />}
                className="h-7 px-2.5 text-xs"
              >
                Add Service Charge
              </Button>
            </div>

            <div className="space-y-2">
              {lines.map((line) => {
                const qty = parseNumericDraft(line.quantity_input ?? line.quantity, 0);
                const price = parseNumericDraft(line.price_input ?? line.unit_price, 0);
                const taxRate = resolveTaxPercent(line.tax_percent_input ?? line.tax_percent, 18);
                const lineSubtotal = qty * price;
                const lineTax = lineSubtotal * (taxRate / 100);
                const lineTotal = lineSubtotal + lineTax;

                return (
                  <div
                    key={line.id}
                    className="p-3.5 rounded-xl bg-admin-bg-subtle border border-admin-border space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2">
                          {line.is_labour ? (
                            <Wrench size={15} className="text-indigo-400 shrink-0" />
                          ) : (
                            <Package size={15} className="text-admin-text-muted shrink-0" />
                          )}
                          {line.is_labour ? (
                            <Input
                              type="text"
                              value={line.item_name}
                              onChange={e => updateLine(line.id, { item_name: e.target.value })}
                              placeholder="Service charge description"
                              aria-label="Service charge description"
                              className="h-7 text-sm font-semibold min-w-[160px]"
                            />
                          ) : (
                            <span className="text-sm font-semibold text-admin-text-primary">
                              {line.item_name}
                            </span>
                          )}
                          {line.is_labour && (
                            <span className="text-[10px] font-bold bg-admin-info-dim text-admin-info px-1.5 py-0.5 rounded border border-admin-info-border shrink-0">
                              SERVICE
                            </span>
                          )}
                          {line.hsn_code && (
                            <span className="text-[10px] font-medium text-admin-text-muted bg-admin-bg-surface px-1.5 py-0.5 rounded border border-admin-border flex items-center gap-1 shrink-0">
                              <Tag size={10} /> HSN: {line.hsn_code}
                            </span>
                          )}
                        </div>
                        {!line.is_labour && (
                          <div className="text-xs">
                            {line.serial_number && line.serial_number.trim() ? (
                              <span className="inline-flex items-center gap-1 text-admin-text-secondary">
                                <span className="font-semibold text-admin-accent-text text-[11px]">S/N:</span>
                                <code className="font-mono text-[11px] bg-admin-bg-base px-1.5 py-0.5 rounded border border-admin-border font-medium text-admin-text-primary">
                                  {line.serial_number}
                                </code>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] text-admin-text-muted">
                                S/N: (optional)
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="flex items-start gap-2">
                        <div className="text-right">
                          <span className="text-sm font-bold text-admin-text-primary">
                            {formatCurrency(lineTotal)}
                          </span>
                          <span className="block text-[10px] text-admin-text-muted">
                            (Tax: {formatCurrency(lineTax)})
                          </span>
                        </div>
                        {line.is_labour && lines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveLine(line.id)}
                            className="p-1 text-admin-text-muted hover:text-admin-urgent-fg rounded hover:bg-admin-urgent-bg/20 transition-colors cursor-pointer"
                            title="Remove service line"
                            aria-label={`Remove ${line.item_name || 'service charge'}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-admin-border/50">
                      <div>
                        <label className="block text-[10px] font-medium text-admin-text-muted mb-1">
                          Qty
                        </label>
                        <Input
                          type="text"
                          inputMode="decimal"
                          placeholder="1"
                          value={line.quantity_input ?? String(line.quantity)}
                          onChange={e => {
                            const draft = sanitizeNumericDraft(e.target.value);
                            const nextQty = draft === '' ? 0 : parseNumericDraft(draft, 0);
                            updateLine(line.id, { quantity: nextQty, quantity_input: draft, line_total_input: undefined, is_rate_auto_derived: false });
                          }}
                          onBlur={() => {
                            const raw = line.quantity_input ?? String(line.quantity);
                            const normalized = normalizeNumericBlur(raw, { min: 1, fallback: 1, keepEmptyOnBlur: true });
                            updateLine(line.id, {
                              quantity: normalized.text === '' ? 0 : normalized.value,
                              quantity_input: normalized.text,
                            });
                          }}
                          className="h-7 text-xs text-center"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between items-center mb-1">
                          <label className="block text-[10px] font-medium text-admin-text-muted">
                            Price (₹)
                          </label>
                          {line.is_rate_auto_derived && (
                            <span className="text-[9px] text-admin-accent font-medium">Auto</span>
                          )}
                        </div>
                        <Input
                          type="text"
                          inputMode="decimal"
                          placeholder="0.00"
                          value={line.price_input ?? String(line.unit_price)}
                          onChange={e => {
                            const draft = sanitizeNumericDraft(e.target.value);
                            updateLine(line.id, {
                              unit_price: parseNumericDraft(draft, 0),
                              price_input: draft,
                              line_total_input: undefined,
                              is_rate_auto_derived: false,
                            });
                          }}
                          onBlur={() => {
                            const raw = line.price_input ?? String(line.unit_price);
                            const normalized = normalizeNumericBlur(raw, { min: 0, fallback: 0, keepEmptyOnBlur: true });
                            updateLine(line.id, {
                              unit_price: normalized.value,
                              price_input: normalized.text,
                            });
                          }}
                          className="h-7 text-xs text-right"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-medium text-admin-text-muted mb-1">
                          Tax (%)
                        </label>
                        <Input
                          type="text"
                          inputMode="decimal"
                          placeholder="18"
                          value={line.tax_percent_input ?? String(taxRate)}
                          onChange={e => {
                            const draft = sanitizeNumericDraft(e.target.value);
                            updateLine(line.id, {
                              tax_percent: resolveTaxPercent(draft, 18),
                              tax_percent_input: draft,
                              line_total_input: undefined,
                              is_rate_auto_derived: false,
                            });
                          }}
                          onBlur={() => {
                            const raw = line.tax_percent_input ?? String(line.tax_percent);
                            const normalized = normalizeNumericBlur(raw, { min: 0, max: 100, fallback: 18, keepEmptyOnBlur: true });
                            updateLine(line.id, {
                              tax_percent: normalized.text === '' ? 18 : normalized.value,
                              tax_percent_input: normalized.text,
                            });
                          }}
                          className="h-7 text-xs text-right"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-medium text-admin-text-muted mb-1 text-right">
                          Line Total (₹)
                        </label>
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.line_total_input !== undefined ? line.line_total_input : lineTotal.toFixed(2)}
                          onChange={e => handleLineTotalChange(line.id, e.target.value)}
                          onBlur={() => handleLineTotalBlur(line.id)}
                          className="h-7 text-xs text-right font-bold"
                        />
                      </div>
                    </div>

                    {/* Tracked Serial Dropdown for Hardware Parts */}
                    {!line.is_labour && (
                      <div className="pt-1.5 border-t border-admin-border/40">
                        <label className="block text-[10px] font-semibold text-admin-text-muted mb-1 uppercase tracking-wider">
                          Serial Number * (Compulsory)
                        </label>
                        <SerialSelectionDropdown
                          productId={line.product_id || null}
                          productName={line.item_name}
                          maxQuantity={qty}
                          selectedSerialIds={line.selected_serial_ids || []}
                          selectedSerialNumbers={line.selected_serial_numbers || []}
                          legacyFreeText={line.serial_number || ''}
                          onChange={(ids, numbers, freeText) => {
                            updateLine(line.id, {
                              selected_serial_ids: ids,
                              selected_serial_numbers: numbers,
                              serial_number: numbers.length > 0 ? numbers.join(', ') : (freeText || null),
                            });
                          }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Totals Breakdown */}
          <div className="p-4 rounded-xl bg-admin-bg-surface border border-admin-border space-y-2.5">
            <div className="flex justify-between items-center text-sm">
              <span className="text-admin-text-secondary">Subtotal</span>
              <span className="font-medium text-admin-text-primary">{formatCurrency(subtotal)}</span>
            </div>

            {/* Pre-GST Discount Control */}
            <div className="p-2.5 rounded-lg bg-admin-bg-subtle border border-admin-border-subtle space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-admin-text-secondary">Discount (Pre-GST)</span>
                <div className="inline-flex rounded-md border border-admin-border overflow-hidden bg-admin-bg-surface">
                  <button
                    type="button"
                    onClick={() => setDiscountType('flat')}
                    className={`px-2 py-0.5 text-xs font-semibold cursor-pointer ${discountType === 'flat' ? 'bg-admin-accent text-admin-text-inverse' : 'text-admin-text-secondary hover:bg-admin-bg-subtle'}`}
                  >
                    ₹
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiscountType('percent')}
                    className={`px-2 py-0.5 text-xs font-semibold cursor-pointer ${discountType === 'percent' ? 'bg-admin-accent text-admin-text-inverse' : 'text-admin-text-secondary hover:bg-admin-bg-subtle'}`}
                  >
                    %
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="text"
                  inputMode="decimal"
                  aria-label="Job Discount"
                  placeholder={discountType === 'percent' ? '0 %' : '0.00'}
                  value={discountInput}
                  onChange={e => setDiscountInput(sanitizeNumericDraft(e.target.value, true))}
                  onBlur={() => setDiscountInput(normalizeNumericBlur(discountInput, { min: 0, max: discountType === 'percent' ? 100 : undefined, keepEmptyOnBlur: true }).text)}
                  className="h-8 text-xs text-right tabular-nums"
                />
                <span className="text-xs font-medium text-admin-danger shrink-0 tabular-nums">
                  - {formatCurrency(discountAmount)}
                </span>
              </div>
            </div>

            <div className="flex justify-between items-center text-sm">
              <span className="text-admin-text-secondary">Total Tax</span>
              <span className="font-medium text-admin-text-primary">{formatCurrency(totalTax)}</span>
            </div>
            <div className="flex justify-between items-center text-sm">
              <span className="text-admin-text-secondary">Round Off</span>
              <span className="font-mono text-admin-text-secondary tabular-nums">
                {formatSignedCurrency(
                  billing?.round_off !== undefined && billing?.round_off !== null
                    ? Number(billing.round_off)
                    : billingTotals.roundOff
                )}
              </span>
            </div>
            <div className="pt-2.5 border-t border-admin-border flex justify-between items-center gap-2">
              <span className="font-bold text-admin-text-primary text-base shrink-0">TOTAL (₹)</span>
              <div className="w-36">
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  aria-label="Total"
                  disabled={lines.length === 0}
                  value={grandTotalInput !== null ? grandTotalInput : grandTotalPreview.toFixed(2)}
                  onChange={e => {
                    const valStr = e.target.value;
                    setGrandTotalInput(valStr);
                    const parsed = parseFloat(valStr);
                    if (!isNaN(parsed) && parsed >= 0) {
                      handleGrandTotalChange(parsed);
                    }
                  }}
                  onBlur={() => {
                    if (grandTotalInput !== null) {
                      const parsed = parseFloat(grandTotalInput);
                      if (!isNaN(parsed) && parsed >= 0) {
                        handleGrandTotalChange(parsed, true);
                      }
                      setGrandTotalInput(null);
                    }
                  }}
                  className="h-8 text-right text-base font-extrabold text-admin-accent py-0"
                />
              </div>
            </div>
          </div>

          {/* Unified Payment Recording Box */}
          <div className="pt-1">
            <PaymentRecordingBox
              invoiceId={billing?.id}
              invoiceCode={billing?.invoice_code}
              customerName={job?.customer_name}
              customerContact={job?.customer_contact}
              grandTotal={billing?.grand_total ?? grandTotalPreview}
              amountPaid={billing?.amount_paid ?? 0}
              paymentMethod={billing?.payment_method || "Cash"}
              status={billing?.status}
              onPaymentRecorded={(data) => {
                onUpdateBilling({
                  ...(billing || {}),
                  id: data.invoice_id || billing?.id,
                  amount_paid: data.amount_paid,
                  status: data.status,
                  paid_at: data.paid_at,
                  payment_method: data.payment_method,
                  grand_total: data.grand_total,
                });
              }}
            />
          </div>
        </div>

          {/* Footer buttons: Print Tax Invoice as a big, prominent full-width button */}
          <div className="space-y-2 border-t border-admin-border p-3.5 bg-admin-bg-subtle rounded-b-xl">
            <Button
              variant="primary"
              onClick={handlePrint}
              disabled={!!printState}
              leftIcon={<Printer size={18} />}
              className="w-full h-11 text-sm font-bold justify-center shadow-xs"
            >
              Print Tax Invoice
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                onClick={handleSendWhatsAppInvoice}
                isLoading={sendingWhatsApp}
                leftIcon={<MessageCircle size={15} />}
                className="w-full h-9 text-xs font-semibold justify-center text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/10"
                title="Share Bill via WhatsApp"
              >
                <span className="truncate">WhatsApp</span>
              </Button>
              <Button
                variant="outline"
                onClick={handleSaveBilling}
                isLoading={billingSaving}
                disabled={billingSaving}
                leftIcon={<Save size={15} />}
                className="w-full h-9 text-xs font-semibold justify-center"
                title={billing?.status === 'paid' ? 'Revise Bill' : billing?.id ? 'Update Bill' : 'Save Bill'}
              >
                <span className="truncate">{billing?.status === 'paid' ? 'Revise Bill' : billing?.id ? 'Update Bill' : 'Save Bill'}</span>
              </Button>
            </div>
          </div>
      </Card>

      {/* Modern Print Progress Modal with Animated Percentage Bar */}
      <PrintProgressModal state={printState} onClose={() => setPrintState(null)} />
    </>
  );
}

