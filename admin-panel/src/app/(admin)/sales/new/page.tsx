"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { PageHeader } from "@/components/common/PageHeader";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/common/Card";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { Button } from "@/components/common/Button";
import { Textarea } from "@/components/common/Textarea";
import { useToast } from "@/components/common/ToastProvider";
import { formatCurrency, formatInvoiceCode, formatSignedCurrency, calculateBillingTotals, DiscountType, Customer, reverseCalcBillFromGrandTotal, roundMoney, LineItem, sanitizeNumericDraft, parseNumericDraft, resolveTaxPercent, normalizeNumericBlur } from "@repairshop/shared";
import { openInvoicePrint } from '@/lib/invoiceClient';
import { CustomerTypeahead } from "@/components/customers/CustomerTypeahead";
import { PrintProgressModal, PrintProgressState } from "@/components/common/PrintProgressModal";
import { SaleLineEditor, SaleInvoiceLineForm, computeSaleLineTotals } from "@/components/sales/SaleLineEditor";
import { 
  ArrowLeft, CheckCircle2, Plus, Printer, 
  User as UserIcon, ShoppingBag, CreditCard 
} from "lucide-react";

// Types matching the RPC signatures
type InvoiceLineParams = {
  product_id?: string | null;
  item_name?: string | null;
  quantity: number;
  selling_rate?: number | null;
  selling_amount?: number | null;
  serial_number?: string | null;
  hsn_code?: string | null;
  tax_percent?: number | null;
  cgst_rate?: number | null;
  sgst_rate?: number | null;
  igst_rate?: number | null;
  tax_mode?: 'inclusive' | 'exclusive' | null;
};

type PreviewInvoiceResponse = {
  subtotal: number;
  total_cgst: number;
  total_sgst: number;
  total_igst: number;
  total_tax: number;
  discount: number;
  round_off: number;
  grand_total: number;
  items: Array<{
    item_name: string;
    quantity: number;
    selling_rate: number;
    taxable_amount: number;
    hsn_code?: string;
    tax_percent?: number;
    cgst_rate: number;
    cgst_amount: number;
    sgst_rate: number;
    sgst_amount: number;
    igst_rate: number;
    igst_amount: number;
    line_total: number;
  }>;
};

// Form state line
type InvoiceLineForm = SaleInvoiceLineForm;

const emptyItem: InvoiceLineForm = {
  inventory_id: "",
  product_id: null,
  item_name: "",
  quantity: 1,
  quantity_input: "1",
  rate_input: "",
  amount_input: "",
  line_total_input: undefined,
  serial_number: "",
  selected_serial_ids: [],
  selected_serial_numbers: [],
  hsn_code: "",
  tax_percent: 18,
  tax_percent_input: "18",
  tax_mode: "exclusive",
  is_rate_auto_derived: false,
};

export default function CreateSalePage() {
  const router = useRouter();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(false);
  const [createdInvoiceCode, setCreatedInvoiceCode] = useState<string | null>(null);
  const [createdInvoiceId, setCreatedInvoiceId] = useState<string | null>(null);
  const [printState, setPrintState] = useState<PrintProgressState | null>(null);

  // Form State
  const [form, setForm] = useState({
    customer_id: null as string | null,
    customer_name: "",
    customer_contact: "",
    customer_email: "",
    customer_gstin: "",
    customer_address: "",
    status: "paid" as 'paid' | 'unpaid' | 'partial' | 'draft',
    payment_method: "Cash" as 'Cash' | 'Card' | 'UPI' | 'Bank Transfer' | 'Other',
    tax_regime: "intra_state" as 'intra_state' | 'inter_state',
    discount_type: "flat" as DiscountType,
    discount: "",
    notes: "",
    amount_paid: "" // Leave empty for auto-fill based on grand_total
  });

  const [items, setItems] = useState<InvoiceLineForm[]>([{ ...emptyItem }]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  
  // Live Preview Data
  const [preview, setPreview] = useState<PreviewInvoiceResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [grandTotalInput, setGrandTotalInput] = useState<string | null>(null);

  const handleGrandTotalChange = (newGrandTotal: number, isBlur = false) => {
    const lineItems: LineItem[] = items.map((it, idx) => ({
      id: String(idx),
      qty: Math.max(1, parseNumericDraft(it.quantity_input ?? it.quantity, 1)),
      rate: parseNumericDraft(it.rate_input, 0),
      taxPct: resolveTaxPercent(it.tax_percent_input ?? it.tax_percent, 18),
    }));

    const result = reverseCalcBillFromGrandTotal(lineItems, newGrandTotal, form.tax_regime);

    setItems(prev =>
      prev.map((item, idx) => {
        const scaled = result.items[idx];
        if (!scaled) return item;
        return {
          ...item,
          rate_input: String(scaled.rate),
          amount_input: String(scaled.subtotal),
          line_total_input: isBlur ? scaled.lineTotal.toFixed(2) : (item.line_total_input || scaled.lineTotal.toFixed(2)),
          is_rate_auto_derived: true,
        };
      })
    );

    setPreview({
      subtotal: result.billSubtotal,
      total_cgst: result.cgst,
      total_sgst: result.sgst,
      total_igst: result.igst,
      total_tax: result.billTax,
      discount: 0,
      round_off: 0,
      grand_total: result.grandTotal,
      items: result.items.map((it, idx) => ({
        item_name: items[idx]?.item_name || 'Item',
        quantity: it.qty,
        selling_rate: it.rate,
        taxable_amount: it.subtotal,
        hsn_code: items[idx]?.hsn_code || undefined,
        tax_percent: it.taxPct,
        cgst_rate: form.tax_regime === 'intra_state' ? it.taxPct / 2 : 0,
        cgst_amount: form.tax_regime === 'intra_state' ? roundMoney(it.taxAmount / 2) : 0,
        sgst_rate: form.tax_regime === 'intra_state' ? it.taxPct / 2 : 0,
        sgst_amount: form.tax_regime === 'intra_state' ? roundMoney(it.taxAmount / 2) : 0,
        igst_rate: form.tax_regime === 'inter_state' ? it.taxPct : 0,
        igst_amount: form.tax_regime === 'inter_state' ? it.taxAmount : 0,
        line_total: it.lineTotal,
      })),
    });
  };

  // Inventory Catalog State
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [activeItemSearchIndex, setActiveItemSearchIndex] = useState<number | null>(null);
  const [focusedResultIndex, setFocusedResultIndex] = useState<number>(-1);

  const activeQuery = activeItemSearchIndex !== null ? items[activeItemSearchIndex]?.item_name : "";

  // Debounced Remote Search
  useEffect(() => {
    if (activeItemSearchIndex === null) {
      setSearchResults([]);
      setIsSearching(false);
      setFocusedResultIndex(-1);
      return;
    }

    const query = (activeQuery || "").trim();
    if (!query) {
      setSearchResults([]);
      setIsSearching(false);
      setFocusedResultIndex(-1);
      return;
    }

    const searchCatalog = async () => {
      setIsSearching(true);
      try {
        const { data, error } = await supabase
          .from("inventory_stock_view")
          .select("id, product_id, name, sku, hsn_sac, unit, tax_mode, cgst_rate, sgst_rate, igst_rate, selling_rate, quantity")
          .or(`name.ilike.%${query}%,sku.ilike.%${query}%`)
          .order("name", { ascending: true })
          .limit(15);

        if (!error && data) {
          setSearchResults(data);
        } else {
          setSearchResults([]);
        }
      } catch (err: any) {
        console.error("Error searching catalog:", err?.message || err);
        setSearchResults([]);
      } finally {
        setIsSearching(false);
        setFocusedResultIndex(-1);
      }
    };

    const timeout = setTimeout(searchCatalog, 300);
    return () => clearTimeout(timeout);
  }, [activeItemSearchIndex, activeQuery]);

  const getProductName = (inv: any): string => {
    return inv?.name || "";
  };

  const getProductSKU = (inv: any): string => {
    return inv?.sku || "";
  };

  const getProductStock = (inv: any): number => {
    return Number(inv?.quantity) || 0;
  };

  // Update preview whenever items or form inputs change
  useEffect(() => {
    const runPreview = async () => {
      if (!items.some(i => i.item_name?.trim() || i.product_id || (i.rate_input && i.quantity))) {
        setPreview(null);
        return;
      }

      setPreviewLoading(true);
      try {
        const payloadItems: InvoiceLineParams[] = items
          .filter(i => (i.item_name?.trim() || i.product_id) && (i.rate_input || i.amount_input))
          .map(i => ({
            product_id: i.product_id || null,
            item_name: i.item_name?.trim() || null,
            quantity: Math.max(1, parseNumericDraft(i.quantity_input ?? i.quantity, 1)),
            selling_rate: i.rate_input.trim() !== '' ? parseNumericDraft(i.rate_input, 0) : null,
            selling_amount: i.amount_input.trim() !== '' ? parseNumericDraft(i.amount_input, 0) : null,
            serial_number: i.serial_number || null,
            hsn_code: i.hsn_code || null,
            tax_percent: resolveTaxPercent(i.tax_percent_input ?? i.tax_percent, 18),
            tax_mode: i.tax_mode || 'exclusive'
          }));

        if (payloadItems.length === 0) {
          setPreview(null);
          return;
        }

        const parsedDisc = Math.max(0, parseNumericDraft(form.discount, 0));
        const { data, error } = await supabase.rpc('preview_invoice', {
          p_items: payloadItems,
          p_tax_regime: form.tax_regime,
          p_discount: form.discount_type === 'flat' ? parsedDisc : 0,
          p_discount_type: form.discount_type,
          p_discount_value: parsedDisc,
        });

        if (error) {
          console.warn("Preview RPC notice:", error.message || error);
          const preLines = payloadItems.map(item => {
            const qty = Math.max(1, Number(item.quantity) || 1);
            const rate = Number(item.selling_rate) || (item.selling_amount ? item.selling_amount / qty : 0);
            const taxPct = Number(item.tax_percent) ?? 18;
            const grossLine = computeSaleLineTotals({
              quantity: qty,
              rate_input: String(rate),
              tax_percent: taxPct,
              tax_mode: item.tax_mode === 'inclusive' ? 'inclusive' : 'exclusive',
            });
            return {
              item_name: item.item_name || 'Item',
              quantity: qty,
              selling_rate: qty > 0 ? roundMoney(grossLine.subtotal / qty) : 0,
              tax_percent: taxPct,
              hsn_code: item.hsn_code || undefined,
            };
          });
          const fallbackTotals = calculateBillingTotals({
            items: preLines.map(l => ({ quantity: l.quantity, unit_price: l.selling_rate, tax_percent: l.tax_percent })),
            discount: parsedDisc,
            discountType: form.discount_type,
            taxRegime: form.tax_regime,
          });
          const calculatedItems = preLines.map(item => {
            const taxable = roundMoney(item.quantity * item.selling_rate);
            const taxAmt = roundMoney(taxable * (item.tax_percent / 100));
            return {
              item_name: item.item_name,
              quantity: item.quantity,
              selling_rate: item.selling_rate,
              taxable_amount: taxable,
              hsn_code: item.hsn_code,
              tax_percent: item.tax_percent,
              cgst_rate: form.tax_regime === 'intra_state' ? item.tax_percent / 2 : 0,
              cgst_amount: form.tax_regime === 'intra_state' ? roundMoney(taxAmt / 2) : 0,
              sgst_rate: form.tax_regime === 'intra_state' ? item.tax_percent / 2 : 0,
              sgst_amount: form.tax_regime === 'intra_state' ? roundMoney(taxAmt / 2) : 0,
              igst_rate: form.tax_regime === 'inter_state' ? item.tax_percent : 0,
              igst_amount: form.tax_regime === 'inter_state' ? taxAmt : 0,
              line_total: roundMoney(taxable + taxAmt)
            };
          });
          setPreview({
            subtotal: fallbackTotals.subtotal,
            total_cgst: fallbackTotals.cgst,
            total_sgst: fallbackTotals.sgst,
            total_igst: fallbackTotals.igst,
            total_tax: fallbackTotals.taxAmount,
            discount: fallbackTotals.discount,
            round_off: fallbackTotals.roundOff,
            grand_total: fallbackTotals.grandTotal,
            items: calculatedItems
          });
          return;
        }

        setPreview(data);
      } catch (err: any) {
        console.error("Preview error:", err?.message || err || "Unknown preview error");
        setPreview(null);
      } finally {
        setPreviewLoading(false);
      }
    };

    const timeout = setTimeout(runPreview, 300);
    return () => clearTimeout(timeout);
  }, [items, form.tax_regime, form.discount, form.discount_type]);

  const validate = () => {
    const newErrors: Record<string, string> = {};
    if (!form.customer_name.trim()) newErrors.customer_name = "Required";
    if (!form.customer_contact.trim()) newErrors.customer_contact = "Required";
    if (items.length === 0 || !items.some((item) => item.item_name?.trim() || item.product_id)) {
      newErrors.items = "Add at least one item";
    }

    items.forEach((item, index) => {
      if (!item.item_name?.trim() && !item.product_id) newErrors[`item_${index}`] = "Name required";
      const parsedQty = parseNumericDraft(item.quantity_input ?? item.quantity, 0);
      if ((item.quantity_input !== undefined && item.quantity_input.trim() === "") || parsedQty <= 0) {
        newErrors[`qty_${index}`] = "> 0";
      }
      const rateEmpty = item.rate_input.trim() === "" && item.amount_input.trim() === "";
      if (rateEmpty || parseNumericDraft(item.rate_input, 0) < 0) {
        newErrors[`rate_${index}`] = "Rate required";
      }
    });

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const updateItem = (index: number, updates: Partial<InvoiceLineForm>) => {
    setItems(current => current.map((item, i) => i === index ? { ...item, ...updates } : item));
  };

  const handleProductSelect = (index: number, inv: any) => {
    if (!inv) {
      updateItem(index, { inventory_id: "", product_id: null, item_name: "", rate_input: "", amount_input: "", line_total_input: undefined, is_rate_auto_derived: false, serial_number: "", hsn_code: "" });
      return;
    }
    const productName = getProductName(inv);
    const rate = inv.selling_rate ? Number(inv.selling_rate) : 0;
    const qty = items[index].quantity || 1;
    const defaultTax = inv?.cgst_rate != null ? (Number(inv.cgst_rate) + Number(inv.sgst_rate || 0)) : 18;
    
    updateItem(index, {
      inventory_id: inv.id,
      product_id: inv.product_id,
      item_name: productName,
      hsn_code: inv?.hsn_sac || "",
      tax_percent: defaultTax,
      tax_percent_input: String(defaultTax),
      rate_input: rate > 0 ? String(rate) : "",
      amount_input: rate ? String(rate * qty) : "",
      line_total_input: undefined,
      is_rate_auto_derived: false,
      serial_number: "",
      tax_mode: inv?.tax_mode || 'exclusive'
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setLoading(true);
    try {
      const payloadItems: InvoiceLineParams[] = items
        .filter(i => i.item_name || i.product_id)
        .map(i => ({
          product_id: i.product_id || null,
          item_name: i.item_name || null,
          quantity: parseNumericDraft(i.quantity_input ?? i.quantity, 0),
          selling_rate: i.rate_input.trim() !== '' ? parseNumericDraft(i.rate_input, 0) : null,
          selling_amount: i.amount_input.trim() !== '' ? parseNumericDraft(i.amount_input, 0) : null,
          serial_number: i.serial_number || null,
          hsn_code: i.hsn_code || null,
          tax_percent: resolveTaxPercent(i.tax_percent_input ?? i.tax_percent, 18),
          tax_mode: i.tax_mode || 'exclusive'
        }));

      // Central Customer Directory: Upsert or link customer
      let customerId = form.customer_id;
      try {
        const { data: { user } } = await supabase.auth.getUser();
        const { data: custData, error: custErr } = await supabase.rpc('find_or_create_customer', {
          p_customer_id: customerId || null,
          p_name: form.customer_name.trim() || 'Walk-in Customer',
          p_phone: form.customer_contact.trim() || null,
          p_email: form.customer_email.trim() || null,
          p_gstin: form.customer_gstin.trim() || null,
          p_address: form.customer_address.trim() || null,
          p_created_via: 'sale',
          p_user_id: user?.id,
        });
        if (!custErr && custData?.id) {
          customerId = custData.id;
        }
      } catch (e) {
        console.warn('Customer upsert warning:', e);
      }

      if (!customerId) {
        throw new Error('Customer could not be resolved. Please enter valid customer details.');
      }

      const parsedDisc = Math.max(0, parseNumericDraft(form.discount, 0));
      const { data, error } = await supabase.rpc('create_invoice', {
        p_customer_name: form.customer_name,
        p_customer_id: customerId,
        p_customer_contact: form.customer_contact || null,
        p_customer_email: form.customer_email || null,
        p_customer_gstin: form.customer_gstin || null,
        p_customer_address: form.customer_address || null,
        p_tax_regime: form.tax_regime,
        p_items: payloadItems,
        p_discount: form.discount_type === 'flat' ? parsedDisc : 0,
        p_discount_type: form.discount_type,
        p_discount_value: parsedDisc,
        p_payment_method: form.payment_method,
        p_status: form.status,
        p_notes: form.notes || null,
        p_job_id: null,
        p_amount_paid: form.amount_paid !== "" ? Number(form.amount_paid) : null
      });

      if (error) throw new Error(error.message);

      // Atomically claim selected serial numbers
      const serialClaims = items
        .map((it, idx) => ({
          line_index: idx,
          product_id: it.product_id || null,
          serial_ids: it.selected_serial_ids || [],
        }))
        .filter((c) => c.serial_ids.length > 0);

      if (serialClaims.length > 0 && data?.invoice_id) {
        const { error: claimErr } = await supabase.rpc('claim_invoice_serials', {
          p_invoice_id: data.invoice_id,
          p_claims: serialClaims,
        });

        if (claimErr) {
          console.error('Serial claim warning:', claimErr);
          showToast(`Invoice created, but serial claim notice: ${claimErr.message}`, 'error');
        }
      }

      setCreatedInvoiceCode(formatInvoiceCode(data.invoice_code, new Date()));
      setCreatedInvoiceId(data.invoice_id);
      showToast("Invoice created.", "success");
    } catch (err: any) {
      console.error(err);
      showToast(err.message || "Failed to create invoice", "error");
    } finally {
      setLoading(false);
    }
  };

  if (createdInvoiceCode) {
    return (
      <div className="flex flex-col items-center justify-center py-20 h-full">
        <div className="w-16 h-16 bg-admin-completed-bg border border-admin-completed-border rounded-full flex items-center justify-center mb-5">
          <CheckCircle2 size={32} className="text-admin-completed-text" />
        </div>
        <h2 className="text-2xl font-bold text-admin-text-primary mb-2">Invoice Created</h2>
        <p className="text-admin-text-secondary mb-8">Invoice Code: <span className="font-mono font-semibold text-admin-text-primary">{createdInvoiceCode}</span></p>
        
        <div className="flex gap-4">
          <Button variant="outline" leftIcon={<ArrowLeft size={16} />} onClick={() => router.push("/sales")}>
            Back to Invoices
          </Button>
          <Button 
            leftIcon={<Printer size={16} />} 
            onClick={async () => {
              if (!createdInvoiceId) return;
              setPrintState({ isOpen: true, percent: 15, message: 'Preparing invoice document...' });
              try {
                await openInvoicePrint(
                  { docType: 'final', invoiceId: createdInvoiceId },
                  (percent, message) => setPrintState({ isOpen: true, percent, message })
                );
                setPrintState({ isOpen: true, percent: 100, message: 'Print dialog opened', isComplete: true });
                setTimeout(() => setPrintState(null), 1200);
              } catch (e: any) {
                setPrintState(null);
                showToast(e.message || 'Failed to print invoice', 'error');
              }
            }}
          >
            Print Invoice
          </Button>
          <Button variant="outline" leftIcon={<Plus size={16} />} onClick={() => {
            setCreatedInvoiceCode(null);
            setCreatedInvoiceId(null);
            setForm({...form, customer_name: "", customer_contact: "", discount: "0"});
            setItems([{...emptyItem}]);
          }}>
            New Invoice
          </Button>
        </div>

        <PrintProgressModal state={printState} onClose={() => setPrintState(null)} />
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-5xl mx-auto pb-20">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="sm" onClick={() => router.back()} className="text-admin-text-muted">
          <ArrowLeft size={16} />
        </Button>
        <PageHeader 
          title="New Counter Sale" 
          description="Create an itemized GST invoice with per-line editable tax & prices"
        />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <Card>
          <CardHeader className="pb-3 border-b border-admin-border">
            <div className="flex items-center gap-2">
              <UserIcon size={18} className="text-admin-accent" />
              <CardTitle>Customer Details</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="col-span-1 md:col-span-2">
              <label className="block text-sm font-medium text-admin-text-secondary mb-1">Customer Name *</label>
              <CustomerTypeahead
                name={form.customer_name}
                selectedCustomerId={form.customer_id}
                onSelectCustomer={(c: Customer) => {
                  setForm(prev => ({
                    ...prev,
                    customer_id: c.id,
                    customer_name: c.name,
                    customer_contact: c.phone || "",
                    customer_email: c.email || "",
                    customer_gstin: c.gstin || "",
                    customer_address: c.address || "",
                  }));
                }}
                onChangeName={(val: string) => setForm(prev => ({ ...prev, customer_name: val, customer_id: null }))}
                onClearCustomer={() => setForm(prev => ({ ...prev, customer_id: null }))}
                error={errors.customer_name}
                placeholder="Search existing customer or enter name..."
              />
            </div>

            <div className="col-span-1 lg:col-span-2">
              <label className="block text-sm font-medium text-admin-text-secondary mb-1">Contact Number *</label>
              <Input type="tel" value={form.customer_contact} onChange={(e) => setForm({...form, customer_contact: e.target.value})} error={!!errors.customer_contact} />
            </div>
            <div className="col-span-1 lg:col-span-2">
              <label className="block text-sm font-medium text-admin-text-secondary mb-1">Email (Optional)</label>
              <Input type="email" value={form.customer_email} onChange={(e) => setForm({...form, customer_email: e.target.value})} />
            </div>
            <div className="col-span-1 lg:col-span-2">
              <label className="block text-sm font-medium text-admin-text-secondary mb-1">GSTIN (Optional)</label>
              <Input value={form.customer_gstin} onChange={(e) => setForm({...form, customer_gstin: e.target.value})} />
            </div>
            <div className="col-span-1 md:col-span-2 lg:col-span-4">
              <label className="block text-sm font-medium text-admin-text-secondary mb-1">Billing & Delivery Address (Optional)</label>
              <Textarea
                rows={2}
                value={form.customer_address}
                onChange={(e) => setForm({ ...form, customer_address: e.target.value })}
                placeholder="Enter customer physical address..."
                className="text-sm"
              />
            </div>
          </CardContent>
        </Card>

        <Card className="overflow-visible">
          <CardHeader className="pb-3 border-b border-admin-border">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingBag size={18} className="text-admin-accent" />
                <CardTitle>Itemized Charges</CardTitle>
              </div>
              <div className="flex items-center gap-2">
                 <label className="text-sm font-medium text-admin-text-secondary">Tax Regime:</label>
                 <Select value={form.tax_regime} onChange={(e) => setForm({...form, tax_regime: e.target.value as any})} className="py-1 text-sm h-8">
                   <option value="intra_state">Intra-State (CGST + SGST)</option>
                   <option value="inter_state">Inter-State (IGST)</option>
                 </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0 overflow-visible">
            <SaleLineEditor
              items={items}
              errors={errors}
              activeItemSearchIndex={activeItemSearchIndex}
              searchResults={searchResults}
              isSearching={isSearching}
              focusedResultIndex={focusedResultIndex}
              setActiveItemSearchIndex={setActiveItemSearchIndex}
              setFocusedResultIndex={setFocusedResultIndex}
              onUpdateItem={updateItem}
              onSelectCatalogProduct={handleProductSelect}
              onRemoveItem={(index) =>
                setItems((curr) => (curr.length > 1 ? curr.filter((_, i) => i !== index) : curr))
              }
              getProductName={getProductName}
              getProductSKU={getProductSKU}
              getProductStock={getProductStock}
            />
            <div className="p-4 border-t border-admin-border bg-admin-bg-subtle">
              <Button type="button" variant="outline" leftIcon={<Plus size={16} />} onClick={() => setItems([...items, { ...emptyItem }])}>
                Add Another Item
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-4">
            <Card>
              <CardHeader className="pb-3 border-b border-admin-border">
                <div className="flex items-center gap-2">
                  <CreditCard size={18} className="text-admin-accent" />
                  <CardTitle>Payment & Notes</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-admin-text-secondary mb-1">Status</label>
                  <Select value={form.status} onChange={(e) => setForm({...form, status: e.target.value as any})}>
                    <option value="paid">Paid</option>
                    <option value="unpaid">Unpaid</option>
                    <option value="draft">Draft (Unissued)</option>
                  </Select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-admin-text-secondary mb-1">Payment Method</label>
                  <Select value={form.payment_method} onChange={(e) => setForm({...form, payment_method: e.target.value as any})}>
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI / QR</option>
                    <option value="Card">Card</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </Select>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-admin-text-secondary mb-1">Internal Notes (Optional)</label>
                  <Textarea 
                    rows={3} 
                    placeholder="Add warranty terms, item serials, or special payment notes..." 
                    value={form.notes} 
                    onChange={(e) => setForm({...form, notes: e.target.value})}
                  />
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-3 border-b border-admin-border">
                <CardTitle>Bill Totals</CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-3">
                <div className="flex justify-between text-sm">
                  <span className="text-admin-text-secondary">Subtotal (Pre-Tax):</span>
                  <span className="font-medium text-admin-text-primary">
                    {formatCurrency(preview?.subtotal || 0)}
                  </span>
                </div>

                {/* Pre-GST Discount (Flat Rs or %) */}
                <div className="py-2 px-2.5 rounded-lg bg-admin-bg-subtle border border-admin-border-subtle space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-admin-text-secondary">Discount (Pre-GST)</span>
                    <div className="inline-flex rounded-md border border-admin-border overflow-hidden bg-admin-bg-surface">
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, discount_type: 'flat' })}
                        className={`px-2 py-0.5 text-xs font-semibold cursor-pointer ${form.discount_type === 'flat' ? 'bg-admin-accent text-admin-text-inverse' : 'text-admin-text-secondary hover:bg-admin-bg-subtle'}`}
                      >
                        ₹
                      </button>
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, discount_type: 'percent' })}
                        className={`px-2 py-0.5 text-xs font-semibold cursor-pointer ${form.discount_type === 'percent' ? 'bg-admin-accent text-admin-text-inverse' : 'text-admin-text-secondary hover:bg-admin-bg-subtle'}`}
                      >
                        %
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      type="text"
                      inputMode="decimal"
                      aria-label="Pre-GST Discount"
                      placeholder={form.discount_type === 'percent' ? '0 %' : '0.00'}
                      value={form.discount}
                      onChange={(e) => setForm({ ...form, discount: sanitizeNumericDraft(e.target.value, true) })}
                      onBlur={() => setForm({ ...form, discount: normalizeNumericBlur(form.discount, { min: 0, max: form.discount_type === 'percent' ? 100 : undefined, keepEmptyOnBlur: true }).text })}
                      className="h-8 text-xs text-right tabular-nums"
                    />
                    <span className="text-xs font-medium text-admin-danger shrink-0 tabular-nums">
                      - {formatCurrency(preview?.discount || 0)}
                    </span>
                  </div>
                </div>
                
                {form.tax_regime === 'intra_state' ? (
                  <>
                    <div className="flex justify-between text-sm">
                      <span className="text-admin-text-secondary">CGST:</span>
                      <span className="font-medium text-admin-text-primary">
                        {formatCurrency(preview?.total_cgst || 0)}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-admin-text-secondary">SGST:</span>
                      <span className="font-medium text-admin-text-primary">
                        {formatCurrency(preview?.total_sgst || 0)}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between text-sm">
                    <span className="text-admin-text-secondary">IGST:</span>
                    <span className="font-medium text-admin-text-primary">
                      {formatCurrency(preview?.total_igst || 0)}
                    </span>
                  </div>
                )}

                <div className="flex justify-between text-sm">
                  <span className="text-admin-text-secondary">Total Tax:</span>
                  <span className="font-medium text-admin-text-primary">
                    {formatCurrency(preview?.total_tax || 0)}
                  </span>
                </div>

                <div className="flex justify-between text-sm">
                  <span className="text-admin-text-secondary">Round Off:</span>
                  <span className="font-mono text-admin-text-secondary tabular-nums">
                    {formatSignedCurrency(Number(preview?.round_off || 0))}
                  </span>
                </div>
                
                <div className="pt-3 border-t border-admin-border flex justify-between items-center gap-3">
                  <span className="text-base font-bold text-admin-text-primary shrink-0">
                    Grand Total:
                  </span>
                  <div className="relative w-36">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-admin-text-secondary pointer-events-none select-none">
                      ₹
                    </span>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      aria-label="Grand Total"
                      disabled={items.length === 0 || !items.some(i => i.item_name?.trim() || i.product_id)}
                      value={grandTotalInput !== null ? grandTotalInput : (preview?.grand_total !== undefined ? preview.grand_total.toFixed(2) : "")}
                      onChange={(e) => {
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
                      className="text-right text-base font-bold text-admin-text-primary pl-7 pr-2.5 tabular-nums rounded-md"
                    />
                  </div>
                </div>

                {/* Amount Paid & Fast Cash */}
                <div className="space-y-2.5 pt-2 border-t border-admin-border">
                  <div className="flex justify-between items-center gap-3">
                    <div>
                      <span className="text-sm font-medium text-admin-text-secondary">Amount Paid:</span>
                    </div>
                    <div className="relative w-36">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-admin-text-muted pointer-events-none select-none">
                        ₹
                      </span>
                      <Input 
                        type="number" min="0" step="0.01" 
                        placeholder={(form.status === 'paid' ? preview?.grand_total || 0 : 0).toString()}
                        value={form.amount_paid} 
                        onChange={(e) => setForm({...form, amount_paid: e.target.value})} 
                        className="text-right pl-7 pr-2.5 text-xs font-semibold tabular-nums"
                        aria-label="Amount Paid"
                      />
                    </div>
                  </div>

                  {/* Fast Cash Shortcuts */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-admin-text-secondary uppercase tracking-wider">
                      Fast Cash
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setForm({
                          ...form, 
                          amount_paid: String(preview?.grand_total || 0),
                          payment_method: 'Cash',
                          status: 'paid'
                        })}
                        className="min-h-[44px] sm:min-h-[34px] px-3 text-xs rounded-md border border-admin-border-control bg-admin-bg-surface hover:bg-admin-accent-subtle hover:border-admin-accent hover:text-admin-accent-text text-admin-text-secondary font-medium transition-colors cursor-pointer"
                      >
                        Exact
                      </button>
                      {[500, 1000, 2000].map((denomination) => (
                        <button
                          key={denomination}
                          type="button"
                          onClick={() => setForm({
                            ...form, 
                            amount_paid: String(denomination),
                            payment_method: 'Cash',
                            status: denomination >= (preview?.grand_total || 0) ? 'paid' : form.status
                          })}
                          className="min-h-[44px] sm:min-h-[34px] px-3 text-xs rounded-md border border-admin-border-control bg-admin-bg-surface hover:bg-admin-accent-subtle hover:border-admin-accent hover:text-admin-accent-text text-admin-text-secondary font-medium transition-colors tabular-nums cursor-pointer"
                        >
                          ₹{denomination}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Change Due / Balance Due */}
                  {Number(form.amount_paid || 0) > (preview?.grand_total || 0) && (
                    <div className="flex justify-between items-center text-xs p-2.5 rounded-md bg-admin-accent-subtle border border-admin-border">
                      <span className="font-semibold text-admin-text-primary">Change to Return:</span>
                      <span className="font-bold text-admin-accent-text text-sm tabular-nums">
                        {formatCurrency(Number(form.amount_paid) - (preview?.grand_total || 0))}
                      </span>
                    </div>
                  )}
                  {form.amount_paid !== "" && Number(form.amount_paid || 0) < (preview?.grand_total || 0) && (
                    <div className="flex justify-between items-center text-xs p-2.5 rounded-md bg-admin-bg-surface border border-admin-border">
                      <span className="text-admin-text-secondary">Balance Remaining:</span>
                      <span className="font-bold text-admin-urgent-fg tabular-nums">
                        {formatCurrency((preview?.grand_total || 0) - Number(form.amount_paid || 0))}
                      </span>
                    </div>
                  )}
                </div>
                
                <div className="pt-4">
                  <Button type="submit" className="w-full" disabled={loading} isLoading={loading}>
                    Create Invoice
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </form>
    </div>
  );
}
