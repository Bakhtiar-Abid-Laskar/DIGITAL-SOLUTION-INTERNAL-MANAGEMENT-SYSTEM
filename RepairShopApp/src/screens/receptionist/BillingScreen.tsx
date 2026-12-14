import React, { useState, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { AppPressable } from '../../components/common/AppPressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { showAlert } from '../../context/ToastContext';
import { useRoute, useFocusEffect } from '@react-navigation/native';
import { supabase } from '../../lib/supabase';
import { Job, JobMaterial } from '../../types/job';
import {
  formatCurrency,
  formatInvoiceCode,
  buildWhatsAppMessage,
  WhatsAppEventType,
  calculateBillingTotals,
  DiscountType,
  ItemizedBillLine,
  reverseCalcBillFromGrandTotal,
  LineItem,
  parseNumericDraft,
  resolveTaxPercent,
  createExtraServiceLine,
  isServiceChargeInvoiceItem,
  POSTGREST_EXCLUDED_INVOICE_STATUS_LIST,
} from '@repairshop/shared';
import { SkeletonList } from '../../components/common/SkeletonCard';
import ErrorState from '../../components/common/ErrorState';
import AppHeader from '../../components/common/AppHeader';
import StatusBadge from '../../components/jobs/StatusBadge';
import { Printer, MessageCircle, Mail, ArrowRight, ArrowLeft, CheckCircle2, Hash, Wrench, Package } from 'lucide-react-native';
import Button from '../../components/common/Button';
import { colors, radius, spacing, shadow, typography } from '../../tokens';
import { useBottomInsetPadding } from '../../hooks/useBottomInsetPadding';
import { useToast } from '../../context/ToastContext';
import { openWhatsAppChat } from '../../utils/openWhatsAppChat';
import { usePdfGenerator } from '../../context/PdfProgressContext';

import ItemizedBillTable, { ItemizedLineItem } from '../../components/billing/ItemizedBillTable';
import ItemizedBillTotals from '../../components/billing/ItemizedBillTotals';
import PaymentRecordingBox from '../../components/billing/PaymentRecordingBox';

export default function BillingScreen() {
  const route = useRoute<any>();
  const jobId = route.params?.jobId;
  const insets = useSafeAreaInsets();
  const bottomPadding = useBottomInsetPadding('nav_actions');
  const { showToast } = useToast();
  const { generatePdf } = usePdfGenerator();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [job, setJob] = useState<(Job & { technician_name?: string; job_type_ref?: any }) | null>(null);
  const [materials, setMaterials] = useState<any[]>([]);
  const [invoice, setInvoice] = useState<any>(null);

  // Step 1 = Review; Step 2 = Itemized Bill
  const [step, setStep] = useState<'review' | 'itemized'>('review');
  const [itemizedLines, setItemizedLines] = useState<ItemizedLineItem[]>([]);
  const [discountType, setDiscountType] = useState<DiscountType>('flat');
  const [discountInput, setDiscountInput] = useState<string>('');

  const fetchBillingData = async () => {
    try {
      setLoading(true);
      setError(null);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not authenticated');

      // Fetch job with linked customer, job_type, technician, and serial_number
      const { data: jobData, error: jobError } = await supabase
        .from('jobs')
        .select(`
          *,
          customer:customers(address, gstin, email, phone, name),
          technician:users!jobs_technician_id_fkey(name, phone),
          job_type_ref:job_types!jobs_job_type_ref_id_fkey(id, title, customer_charge_amount)
        `)
        .eq('id', jobId)
        .single();
      if (jobError) throw jobError;
      setJob({
        ...jobData,
        customer_address: jobData.customer_address || jobData.customer?.address || null,
        technician_name: jobData.technician?.name,
      });

      // Fetch job materials with linked product HSN
      const { data: matsData, error: matsError } = await supabase
        .from('job_materials')
        .select('*, product:products(hsn_sac)')
        .eq('job_id', jobId);
      if (matsError) throw matsError;
      setMaterials(matsData || []);

      // Fetch existing active invoice if already created (exclude cancelled/amended)
      const { data: invData, error: invError } = await supabase
        .from('invoices')
        .select('*, invoice_items(*)')
        .eq('job_id', jobId)
        .not('status', 'in', POSTGREST_EXCLUDED_INVOICE_STATUS_LIST)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (invError) throw invError;

      if (invData) {
        setInvoice(invData);
        setDiscountType(invData.discount_type === 'percent' ? 'percent' : 'flat');
        const loadedDisc = Number(invData.discount_value ?? invData.discount ?? 0);
        setDiscountInput(loadedDisc > 0 ? String(loadedDisc) : '');
        setStep('itemized'); // Open directly into itemized view if invoice exists

        // Map existing invoice_items into itemized lines
        const loadedLines: ItemizedLineItem[] = (invData.invoice_items || []).map((it: any) => {
          const isLabour = isServiceChargeInvoiceItem(it, jobData?.job_type_ref?.title, matsData || []);
          const taxPct = it.tax_percent !== undefined && it.tax_percent !== null
            ? resolveTaxPercent(it.tax_percent, 18)
            : resolveTaxPercent(Number(it.cgst_rate || 0) + Number(it.sgst_rate || 0) || Number(it.igst_rate || 0), 18);
          const qtyVal = Number(it.quantity) || 1;
          const priceVal = Number(it.selling_rate) || 0;

          return {
            id: it.id,
            item_name: it.item_name,
            quantity: qtyVal,
            quantity_input: String(qtyVal),
            unit_price: priceVal,
            price_input: String(priceVal),
            tax_percent: taxPct,
            tax_percent_input: String(taxPct),
            hsn_code: it.hsn_code || null,
            serial_number: it.serial_number || null,
            is_labour: isLabour,
            product_id: it.product_id || null,
          };
        });
        setItemizedLines(loadedLines);
      } else {
        setInvoice(null);
        setStep('review'); // New bill starts on review step

        // Build default itemized lines from materials + linked service charge
        const defaultLines: ItemizedLineItem[] = (matsData || []).map((m: any) => {
          const qtyVal = Number(m.quantity) || 1;
          const priceVal = Number(m.unit_cost) || 0;
          return {
            id: m.id,
            item_name: m.material_name,
            quantity: qtyVal,
            quantity_input: String(qtyVal),
            unit_price: priceVal,
            price_input: priceVal > 0 ? String(priceVal) : '',
            tax_percent: 18, // defaults to 18%
            tax_percent_input: '18',
            hsn_code: m.product?.hsn_sac || null,
            is_labour: false,
            product_id: m.product_id || null,
          };
        });

        const serviceCharge = Number(jobData?.job_type_ref?.customer_charge_amount) || 0;
        const serviceTitle = jobData?.job_type_ref?.title || 'Service / Labour Charge';
        if (serviceCharge > 0 || defaultLines.length === 0) {
          defaultLines.push({
            id: 'job-labour-line',
            item_name: serviceTitle,
            quantity: 1,
            quantity_input: '1',
            unit_price: serviceCharge,
            price_input: serviceCharge > 0 ? String(serviceCharge) : '',
            tax_percent: 18, // defaults to 18%
            tax_percent_input: '18',
            is_labour: true,
          });
        }
        setItemizedLines(defaultLines);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(useCallback(() => { fetchBillingData(); }, [jobId]));

  const handleUpdateLine = (id: string, updates: Partial<ItemizedLineItem>) => {
    setItemizedLines(prev =>
      prev.map(line => (line.id === id ? { ...line, ...updates } : line))
    );
  };

  const handleAddServiceLine = () => {
    setItemizedLines(prev => [...prev, createExtraServiceLine('extra-service', 'Service Charge')]);
  };

  const handleRemoveServiceLine = (id: string) => {
    setItemizedLines(prev => (prev.length <= 1 ? prev : prev.filter(line => line.id !== id)));
  };

  const handleUpdateGrandTotal = (newGrandTotal: number) => {
    const lineItems: LineItem[] = itemizedLines.map(l => ({
      id: l.id,
      qty: Math.max(1, parseNumericDraft(l.quantity_input ?? l.quantity, 1)),
      rate: parseNumericDraft(l.price_input ?? l.unit_price, 0),
      taxPct: resolveTaxPercent(l.tax_percent_input ?? l.tax_percent, 18),
    }));

    const result = reverseCalcBillFromGrandTotal(lineItems, newGrandTotal, 'intra_state');

    setItemizedLines(prev =>
      prev.map(line => {
        const scaled = result.items.find(si => si.id === line.id);
        if (!scaled) return line;
        return {
          ...line,
          unit_price: scaled.rate,
          price_input: String(scaled.rate),
          line_total_input: scaled.lineTotal.toFixed(2),
          is_rate_auto_derived: true,
        };
      })
    );
  };

  // Calculations via shared billing functions
  const discountValueParsed = Math.max(0, parseNumericDraft(discountInput, 0));
  const billingTotals = useMemo(
    () => calculateBillingTotals({ items: itemizedLines, discount: discountValueParsed, discountType }),
    [itemizedLines, discountValueParsed, discountType]
  );
  const subtotal = billingTotals.subtotal;
  const totalTax = billingTotals.taxAmount;
  const grandTotal = billingTotals.grandTotal;
  const roundOff = billingTotals.roundOff ?? 0;

  const handleSaveBill = async () => {
    if (invoice?.id && invoice?.status === 'paid') {
      showAlert(
        'Create Revised Invoice?',
        `This invoice is paid and finalized. Saving changes will issue a new revised invoice (e.g. ${formatInvoiceCode(invoice.invoice_code, invoice.created_at)}-R1) and mark the original as amended for accounting compliance. Continue?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Create Revision', onPress: () => void executeSaveBill(true) },
        ]
      );
      return;
    }
    await executeSaveBill(false);
  };

  const executeSaveBill = async (isRevision = false) => {
    for (const line of itemizedLines) {
      if (!line.item_name.trim()) {
        showToast({ title: 'Validation Error', message: 'Please enter a description for every line item.', type: 'error' });
        return;
      }
      const qtyDraft = line.quantity_input ?? String(line.quantity);
      if (qtyDraft.trim() === '' || parseNumericDraft(qtyDraft, 0) <= 0) {
        showToast({ title: 'Validation Error', message: `Quantity for "${line.item_name}" must be > 0.`, type: 'error' });
        return;
      }
      const priceDraft = line.price_input ?? String(line.unit_price);
      if (priceDraft.trim() === '' || parseNumericDraft(priceDraft, -1) < 0) {
        showToast({ title: 'Validation Error', message: `Price for "${line.item_name}" is required.`, type: 'error' });
        return;
      }
    }

    try {
      setSaving(true);
      const itemsToBill = itemizedLines.map(line => {
        const qty = parseNumericDraft(line.quantity_input ?? line.quantity, 1);
        const rate = parseNumericDraft(line.price_input ?? line.unit_price, 0);
        const taxRate = resolveTaxPercent(line.tax_percent_input ?? line.tax_percent, 18);
        return {
          product_id: line.product_id || null,
          item_name: line.item_name,
          quantity: qty,
          unit_price: rate,
          selling_rate: rate,
          selling_amount: qty * rate,
          tax_percent: taxRate,
          hsn_code: line.hsn_code || null,
          serial_number: line.serial_number || null,
        };
      });

      let newInvoice = invoice;
      if (isRevision && invoice?.id) {
        // Issue revised invoice atomically via create_revised_invoice RPC
        const { data: revData, error: revErr } = await supabase.rpc('create_revised_invoice', {
          p_original_invoice_id: invoice.id,
          p_items: itemsToBill,
          p_discount: billingTotals.discount,
          p_discount_type: discountType,
          p_discount_value: discountValueParsed,
          p_payment_method: invoice?.payment_method || 'Cash',
          p_notes: `Revision for Job ${job?.job_code || ''}`,
        });
        if (revErr) throw revErr;

        const { data: fetchInv } = await supabase
          .from('invoices')
          .select('*, invoice_items(*)')
          .eq('id', revData?.new_invoice_id)
          .single();
        newInvoice = fetchInv;
        showToast({ title: 'Revision Issued', message: `Revised invoice ${revData?.new_invoice_code} issued successfully.`, type: 'success' });
      } else if (!invoice?.id) {
        // Resolve or create customer record — required by the new create_invoice signature
        let customerId: string | null = null;
        if (job?.customer_name) {
          const { data: custData } = await supabase.rpc('find_or_create_customer', {
            p_customer_id: null,
            p_name: job.customer_name,
            p_phone: job.customer_contact || null,
            p_email: job.customer_email || null,
            p_gstin: job.customer_gstin || null,
            p_address: job.customer_address || (job as any)?.customer?.address || null,
            p_created_via: 'job',
            p_user_id: null,
          });
          if (custData?.id) customerId = custData.id;
        }
        if (!customerId) throw new Error('Could not resolve customer. Ensure a customer record exists before saving billing.');

        // Create new invoice atomically via create_invoice RPC
        const { data, error } = await supabase.rpc('create_invoice', {
          p_customer_name: job?.customer_name || 'Walk-in',
          p_customer_id: customerId,
          p_customer_contact: job?.customer_contact || null,
          p_customer_email: job?.customer_email || null,
          p_customer_gstin: job?.customer_gstin || null,
          p_customer_address: job?.customer_address || (job as any)?.customer?.address || null,
          p_items: itemsToBill,
          p_discount: billingTotals.discount,
          p_discount_type: discountType,
          p_discount_value: discountValueParsed,
          p_payment_method: 'Cash',
          p_status: 'unpaid',
          p_job_id: jobId,
        });
        if (error) throw error;

        // Fetch refreshed active invoice
        const { data: fetchInv } = await supabase
          .from('invoices')
          .select('*, invoice_items(*)')
          .eq('job_id', jobId)
          .not('status', 'in', POSTGREST_EXCLUDED_INVOICE_STATUS_LIST)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        newInvoice = fetchInv;
      } else {
        // Resolve customer_id for the update call (same logic as create path)
        let editCustomerId: string | null = invoice.customer_id || null;
        if (!editCustomerId && job?.customer_name) {
          const { data: custData } = await supabase.rpc('find_or_create_customer', {
            p_customer_id: null,
            p_name: job.customer_name,
            p_phone: job.customer_contact || null,
            p_email: job.customer_email || null,
            p_gstin: job.customer_gstin || null,
            p_address: job.customer_address || (job as any)?.customer?.address || null,
            p_created_via: 'job',
            p_user_id: null,
          });
          if (custData?.id) editCustomerId = custData.id;
        }
        if (!editCustomerId) throw new Error('Could not resolve customer. Ensure a customer record exists before saving billing.');

        // Update existing invoice atomically via update_invoice RPC (avoids client-side generated column mutation)
        const { error: updateError } = await supabase.rpc('update_invoice', {
          p_invoice_id: invoice.id,
          p_customer_name: job?.customer_name || 'Walk-in',
          p_customer_id: editCustomerId,
          p_customer_contact: job?.customer_contact || null,
          p_customer_email: job?.customer_email || null,
          p_customer_gstin: job?.customer_gstin || null,
          p_customer_address: job?.customer_address || (job as any)?.customer?.address || null,
          p_items: itemsToBill,
          p_discount: billingTotals.discount,
          p_discount_type: discountType,
          p_discount_value: discountValueParsed,
          p_payment_method: invoice?.payment_method || 'Cash',
          p_status: invoice?.status === 'draft' ? 'unpaid' : (invoice?.status || 'unpaid'),
        });
        if (updateError) throw updateError;

        const { data: fetchInv } = await supabase
          .from('invoices')
          .select('*, invoice_items(*)')
          .eq('job_id', jobId)
          .not('status', 'in', POSTGREST_EXCLUDED_INVOICE_STATUS_LIST)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        newInvoice = fetchInv;
      }

      // Claim serial numbers if any parts selected tracked units
      const serialClaims = itemizedLines
        .map((line, idx) => ({
          line_index: idx,
          product_id: line.product_id || null,
          serial_ids: line.selected_serial_ids || [],
        }))
        .filter((c) => c.serial_ids.length > 0);

      if (serialClaims.length > 0 && newInvoice?.id) {
        try {
          await supabase.rpc('claim_invoice_serials', {
            p_invoice_id: newInvoice.id,
            p_claims: serialClaims,
          });
        } catch (cErr: any) {
          console.warn('Job billing serial claim warning:', cErr);
        }
      }

      setInvoice(newInvoice);
      showToast({ title: 'Success', message: 'Itemized bill saved successfully.', type: 'success' });
    } catch (err: any) {
      let errorMsg = err?.message || 'Failed to save billing.';
      if (errorMsg.includes('PAID_INVOICE_LOCKED') || errorMsg.includes('immutable')) {
        errorMsg = 'This invoice is paid and locked. Paid invoices cannot be modified for accounting compliance.';
      }
      showToast({ title: 'Save Failed', message: errorMsg, type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleWhatsApp = async () => {
    if (!job) return;
    const finalTotal = invoice?.grand_total ?? grandTotal;
    const finalRoundOff = invoice?.round_off !== undefined && invoice?.round_off !== null
      ? Number(invoice.round_off)
      : (billingTotals.roundOff ?? 0);
    const amountPaid = invoice?.amount_paid !== undefined && invoice?.amount_paid !== null
      ? Number(invoice.amount_paid)
      : 0;
    const balanceDue = Math.max(0, Number(finalTotal) - amountPaid);
    const invCode = invoice?.invoice_code
      ? formatInvoiceCode(invoice.invoice_code, invoice.created_at)
      : job.job_code;

    const invoicePayload = {
      customerName: job.customer_name,
      invoiceCode: invCode,
      jobCode: job.job_code,
      invoiceDate: invoice?.created_at || job?.created_at || new Date().toISOString(),
      subtotal,
      taxAmount: totalTax,
      roundOff: finalRoundOff,
      grandTotal: finalTotal,
      amountPaid,
      balanceDue,
    };

    try {
      showToast({ title: 'Sending...', message: 'Dispatching WhatsApp invoice...', type: 'info' });
      const { data, error } = await supabase.functions.invoke('notify-on-finance-event', {
        body: {
          action: 'SEND_INVOICE_PDF',
          phone: job.customer_contact,
          ...invoicePayload,
          jobId: jobId,
        },
      });

      if (!error && data?.success) {
        showToast({ title: 'WhatsApp Sent', message: 'Invoice sent to customer WhatsApp.', type: 'success' });
        return;
      }
    } catch {
      // Fall through to client deep link
    }

    const msg = buildWhatsAppMessage(WhatsAppEventType.INVOICE_READY, invoicePayload);
    const res = await openWhatsAppChat(job.customer_contact, msg);
    if (!res.success) {
      showToast({ title: 'WhatsApp Error', message: res.error || 'Could not open WhatsApp.', type: 'error' });
    }
  };

  const handleEmail = async () => {
    if (!job) return;
    if (!invoice) { showToast({ title: 'Error', message: 'Please save bill first.', type: 'error' }); return; }
    if (!job.customer_email) { showToast({ title: 'Missing Email', message: 'No customer email found.', type: 'error' }); return; }
    try {
      showToast({ title: 'Sending...', message: 'Sending email invoice...', type: 'info' });
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
      const res = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/send-invoice-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ job_id: jobId, customer_email: job.customer_email })
      });
      if (!res.ok) { const text = await res.text().catch(() => ''); throw new Error(text || 'Edge Function failed'); }
      const data = await res.json().catch(() => ({}));
      showToast({ title: 'Email Sent', message: data.message || 'Invoice emailed successfully.', type: 'success' });
    } catch (error: any) {
      showToast({ title: 'Email Failed', message: error.message, type: 'error' });
    }
  };

  const handlePrint = async () => {
    if (!job) return;
    if (invoice?.id) {
      await generatePdf({
        request: { docType: 'final', invoiceId: invoice.id },
        title: 'Generating Tax Invoice',
        mode: 'print',
      });
    } else {
      await generatePdf({
        request: { docType: 'receipt', jobId: job.id },
        title: 'Generating Tax Invoice',
        mode: 'print',
      });
    }
  };

  if (loading) return (
    <View style={styles.container}>
      <AppHeader title="Billing" showBack={true} />
      <SkeletonList count={4} />
    </View>
  );
  if (error || !job) return (
    <View style={styles.container}>
      <AppHeader title="Billing" showBack={true} />
      <ErrorState message={error || 'Failed to load'} onRetry={fetchBillingData} />
    </View>
  );

  return (
    <View style={styles.container}>
      <AppHeader
        title={step === 'review' ? 'Bill Review' : 'Itemized Bill'}
        showBack={true}
      />

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: bottomPadding + 140 }]}>
        {/* Job Info Header */}
        <View style={styles.header}>
          <Text style={styles.jobCode}>{job.job_code}</Text>
          <Text style={styles.customerText}>{job.customer_name} • {job.customer_contact}</Text>
          <View style={styles.badgeRow}>
            <StatusBadge status={job.status} />
          </View>
        </View>

        {/* ─── STEP 1: REVIEW SCREEN ────────────────────────────────────────── */}
        {step === 'review' ? (
          <View style={styles.stepContainer}>
            {job.serial_number ? (
              <View style={styles.reviewSerialBanner}>
                <Hash size={16} color={colors.primary} />
                <Text style={styles.reviewSerialText}>Device S/N: {job.serial_number}</Text>
              </View>
            ) : null}

            {/* Review Summary Card */}
            <View style={styles.reviewCard}>
              <Text style={styles.reviewCardTitle}>Billable Items Summary</Text>

              {/* Service Charge */}
              <View style={styles.reviewItemRow}>
                <View style={styles.reviewItemLeft}>
                  <Wrench size={16} color={colors.primary} />
                  <Text style={styles.reviewItemName}>{job.job_type_ref?.title || 'Service / Labour'}</Text>
                </View>
                <Text style={styles.reviewItemPrice}>
                  {formatCurrency(Number(job.job_type_ref?.customer_charge_amount) || 0)}
                </Text>
              </View>

              {/* Materials */}
              {materials.map((m) => (
                <View key={m.id} style={styles.reviewItemRow}>
                  <View style={styles.reviewItemLeft}>
                    <Package size={16} color={colors.textSecondary} />
                    <Text style={styles.reviewItemName} numberOfLines={1}>
                      {m.material_name} (×{m.quantity})
                    </Text>
                  </View>
                  <Text style={styles.reviewItemPrice}>
                    {formatCurrency(Number(m.total_cost) || 0)}
                  </Text>
                </View>
              ))}

              {materials.length === 0 && !job.job_type_ref?.customer_charge_amount && (
                <Text style={styles.emptyMaterialsText}>No materials or service charges logged yet.</Text>
              )}
            </View>

            {/* Transition Action */}
            <Button
              label="Generate Itemized Bill"
              onPress={() => setStep('itemized')}
              variant="primary"
              style={styles.generateBtn}
            />

          </View>
        ) : (
          /* ─── STEP 2: ITEMIZED BILL SCREEN ──────────────────────────────── */
          <View style={styles.stepContainer}>
            {/* Step back button if invoice not yet saved */}
            {!invoice?.id && (
              <AppPressable style={styles.backToReviewBtn} onPress={() => setStep('review')}>
                <ArrowLeft size={14} color={colors.primary} />
                <Text style={styles.backToReviewText}>Back to Review</Text>
              </AppPressable>
            )}

            {/* 1. Itemized Table (Editable Price & 18% default Tax %) */}
            <ItemizedBillTable
              items={itemizedLines}
              deviceSerialNumber={job.serial_number}
              editable={true}
              addButtonLabel="Add Service Charge"
              canRemoveItem={(it) => Boolean(it.is_labour) && itemizedLines.length > 1}
              onAddItem={handleAddServiceLine}
              onRemoveItem={handleRemoveServiceLine}
              onUpdateItem={handleUpdateLine}
            />

            {/* 2. Totals Card (Subtotal → Discount → Tax Amount → Round Off → Total) */}
            <ItemizedBillTotals
              subtotal={subtotal}
              discount={billingTotals.discount}
              discountType={discountType}
              discountInput={discountInput}
              onChangeDiscountType={setDiscountType}
              onChangeDiscountInput={setDiscountInput}
              totalTax={totalTax}
              roundOff={roundOff}
              grandTotal={grandTotal}
              editable={true}
              onUpdateGrandTotal={handleUpdateGrandTotal}
            />

            {/* 3. Unified Payment Recording Section */}
            <PaymentRecordingBox
              invoiceId={invoice?.id}
              grandTotal={invoice?.grand_total ?? grandTotal}
              amountPaid={invoice?.amount_paid ?? 0}
              paymentMethod={invoice?.payment_method || 'Cash'}
              status={invoice?.status}
              onPaymentRecorded={(data) => {
                setInvoice((prev: any) => ({
                  ...(prev || {}),
                  id: data.invoice_id || invoice?.id,
                  amount_paid: data.amount_paid,
                  status: data.status,
                  paid_at: data.paid_at,
                  payment_method: data.payment_method,
                  grand_total: data.grand_total,
                }));
              }}
            />
          </View>
        )}
      </ScrollView>

      {/* Footer Actions (Step 2 Only) */}
      {step === 'itemized' && (
        <View style={[styles.footer, { paddingBottom: insets.bottom || spacing.md }]}>
          <View style={styles.secondaryActions}>
            <AppPressable style={styles.secondaryBtn} onPress={handlePrint}>
              <Printer size={18} color={colors.textPrimary} />
            </AppPressable>
            <AppPressable style={styles.secondaryBtn} onPress={handleWhatsApp}>
              <MessageCircle size={18} color={colors.textPrimary} />
            </AppPressable>
            <AppPressable style={styles.secondaryBtn} onPress={handleEmail}>
              <Mail size={18} color={colors.textPrimary} />
            </AppPressable>
          </View>
          <Button
            label={invoice?.status === 'paid' ? 'Revise Bill' : invoice?.id ? 'Update Bill' : 'Save Bill'}
            onPress={handleSaveBill}
            loading={saving}
            disabled={saving}
            variant={invoice?.status === 'paid' ? 'secondary' : 'primary'}
            style={styles.primaryBtn}
          />
        </View>
      )}
    </View>
  );
}

function roundMoney(val: number): number {
  return Math.round(val * 100) / 100;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  header: { alignItems: 'center', marginBottom: spacing.lg, paddingVertical: spacing.sm },
  jobCode: { ...typography.h1, color: colors.textPrimary, marginBottom: 2 },
  customerText: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.xs },
  badgeRow: { flexDirection: 'row', gap: spacing.sm },
  stepContainer: { width: '100%' },
  reviewSerialBanner: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.accentSubtle,
    padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.statusInProgressBorder,
    marginBottom: spacing.md, gap: spacing.xs,
  },
  reviewSerialText: { fontSize: 13, fontWeight: '700', color: colors.accentText },
  reviewCard: {
    backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg,
    borderWidth: 1, borderColor: colors.border, marginBottom: spacing.xl, ...shadow.card,
  },
  reviewCardTitle: { ...typography.h3, color: colors.textPrimary, marginBottom: spacing.md },
  reviewItemRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.backgroundAlt,
  },
  reviewItemLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1, marginRight: spacing.sm },
  reviewItemName: { fontSize: 13, fontWeight: '600', color: colors.textPrimary, flex: 1 },
  reviewItemPrice: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  emptyMaterialsText: { fontSize: 13, color: colors.textMuted, fontStyle: 'italic', paddingVertical: spacing.sm },
  generateBtn: { width: '100%', height: 50, borderRadius: radius.md },
  backToReviewBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: spacing.md,
    alignSelf: 'flex-start', paddingVertical: 4,
  },
  backToReviewText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  footer: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: colors.surface, paddingHorizontal: spacing.lg, paddingTop: spacing.md,
    borderTopWidth: 1, borderTopColor: colors.border, ...shadow.nav,
  },
  secondaryActions: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.md },
  secondaryBtn: {
    flex: 1, height: 48, backgroundColor: colors.background, borderRadius: radius.md,
    borderWidth: 1.5, borderColor: colors.border, justifyContent: 'center', alignItems: 'center',
  },
  primaryBtn: { width: '100%', height: 52, backgroundColor: colors.primary },
});
