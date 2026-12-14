import { GRAVITAS_TOKENS } from './tokens';
import { isInvoiceExcludedFromTotals } from './jobFilters';

/**
 * Calculates the total cost of all materials/parts used in a job.
 * @param materials An array of material objects, each containing a total_cost.
 * @returns The sum of all material total_costs. Returns 0 if the array is empty or null.
 */
export function calculatePartsTotal(materials: { total_cost: number }[]): number {
  if (!materials || materials.length === 0) return 0;
  return materials.reduce((acc, curr) => acc + (curr.total_cost || 0), 0);
}

/**
 * Calculates the tax amount based on parts, labour, and tax percentage.
 * Formula: (partsTotal + labourCharge) * (taxPercent / 100)
 * @param partsTotal The total cost of all parts.
 * @param labourCharge The fixed or hourly labour charge applied.
 * @param taxPercent The tax percentage to apply (e.g., 18 for 18%).
 * @returns The calculated tax amount.
 */
export function calculateTaxAmount(partsTotal: number, labourCharge: number, taxPercent: number): number {
  const p = Number(partsTotal) || 0;
  const l = Number(labourCharge) || 0;
  const t = Number(taxPercent) || 0;
  return (p + l) * (t / 100);
}

export type DiscountType = 'flat' | 'percent';

/**
 * Resolves pre-GST discount in rupees from a discount value and mode ('flat' | 'percent').
 */
export function computePreGstDiscountAmount(
  subtotal: number,
  discountValue: number,
  discountType: DiscountType = 'flat'
): number {
  const sub = Math.max(0, roundMoney(Number(subtotal) || 0));
  const raw = Math.max(0, Number(discountValue) || 0);
  if (sub <= 0 || raw <= 0) return 0;
  if (discountType === 'percent') {
    const pct = Math.min(100, raw);
    return roundMoney(sub * (pct / 100));
  }
  return roundMoney(raw);
}

/**
 * Proportionally distributes a pre-GST rupee discount across line taxable amounts
 * with penny reconciliation on the last eligible positive line.
 */
export function allocatePreGstDiscount(
  lineGrossTaxables: number[],
  billDiscount: number
): number[] {
  const n = lineGrossTaxables.length;
  if (n === 0) return [];
  const subtotal = roundMoney(lineGrossTaxables.reduce((s, v) => s + Math.max(0, roundMoney(v)), 0));
  const targetDisc = Math.min(subtotal, Math.max(0, roundMoney(Number(billDiscount) || 0)));
  if (subtotal <= 0 || targetDisc <= 0) return new Array(n).fill(0);

  let lastEligIdx = -1;
  for (let i = 0; i < n; i++) {
    if (roundMoney(lineGrossTaxables[i]) > 0) lastEligIdx = i;
  }
  if (lastEligIdx === -1) return new Array(n).fill(0);

  const allocs = new Array(n).fill(0);
  let allocSum = 0;
  for (let i = 0; i < n; i++) {
    const gross = Math.max(0, roundMoney(lineGrossTaxables[i]));
    if (gross <= 0) {
      allocs[i] = 0;
    } else if (i === lastEligIdx) {
      const remain = roundMoney(targetDisc - allocSum);
      allocs[i] = Math.max(0, Math.min(gross, remain));
    } else {
      const share = roundMoney(targetDisc * (gross / subtotal));
      const clamped = Math.max(0, Math.min(gross, share));
      allocs[i] = clamped;
      allocSum = roundMoney(allocSum + clamped);
    }
  }
  return allocs;
}

/**
 * Calculates the final grand total for an invoice/job.
 * Pre-GST discount is subtracted before applying GST, then rounded to nearest Re 1.
 */
export function calculateGrandTotal(
  partsTotal: number,
  labourCharge: number,
  taxPercent: number,
  discount: number,
  discountType: DiscountType = 'flat'
): number {
  const p = Number(partsTotal) || 0;
  const l = Number(labourCharge) || 0;
  const t = Number(taxPercent) || 0;
  const base = roundMoney(Math.max(0, p + l));
  const discAmt = computePreGstDiscountAmount(base, discount, discountType);
  const netTaxable = roundMoney(Math.max(0, base - discAmt));
  const exact = roundMoney(netTaxable * (1 + t / 100));
  return roundToNearestRupee(exact).grandTotal;
}


/**
 * Rounds exact total to the nearest Re 1 (paise-only rounding), with .50 rounding up.
 * Example: 22679.60 -> 22680.00 (roundOff: +0.40); 100.25 -> 100.00 (roundOff: -0.25).
 */
export function roundToNearestRupee(exactRupees: number): {
  exactTotal: number;
  grandTotal: number;
  roundOff: number;
} {
  const exactPaise = Math.round((Number(exactRupees) || 0) * 100);
  if (exactPaise <= 0) {
    return { exactTotal: 0, grandTotal: 0, roundOff: 0 };
  }
  const roundedPaise = Math.floor((exactPaise + 50) / 100) * 100;
  const roundOffPaise = roundedPaise - exactPaise;

  return {
    exactTotal: roundMoney(exactPaise / 100),
    grandTotal: roundedPaise / 100,
    roundOff: roundMoney(roundOffPaise / 100),
  };
}

/**
 * Formats signed INR amounts with leading +/- before the Rupee symbol (e.g. "+₹0.40", "-₹0.25", "₹0.00").
 */
export function formatSignedCurrency(amount: number): string {
  const val = roundMoney(Number(amount) || 0);
  if (val > 0) return `+₹${val.toFixed(2)}`;
  if (val < 0) return `-₹${Math.abs(val).toFixed(2)}`;
  return '₹0.00';
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}
/**
 * Returns the Indian financial year string (April–March) in Asia/Kolkata timezone.
 * Example: April 2026 – March 2027 -> "2026-27".
 */
export function getFinancialYear(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const validDate = d && !isNaN(d.getTime()) ? d : new Date();
  let year: number;
  let month: number;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: 'numeric',
    }).formatToParts(validDate);
    year = Number(parts.find(p => p.type === 'year')?.value);
    month = Number(parts.find(p => p.type === 'month')?.value);
    if (!year || !month) throw new Error('Date parts unavailable');
  } catch {
    year = validDate.getFullYear();
    month = validDate.getMonth() + 1;
  }
  if (month >= 4) {
    return `${year}-${String(year + 1).slice(-2)}`;
  }
  return `${year - 1}-${String(year).slice(-2)}`;
}

/**
 * Converts a stored invoice_code to the display format DS/YYYY-YY/NNNN.
 *
 * Financial year: April of one calendar year through March of the next.
 *   April 2026 - March 2027  ->  "2026-27"
 *
 * Supported stored formats:
 *   INV-2026-0066     ->  DS/2026-27/0066
 *   INV-2026-0066-R1  ->  DS/2026-27/0066-R1
 *   DS/2026-27/0001   ->  returned unchanged
 *   Any other string  ->  returned unchanged (safe fallback)
 */
export function formatInvoiceCode(storedCode: string, invoiceDate?: Date | string | null): string {
  if (!storedCode) return storedCode;
  if (/^DS\/\d{4}-\d{2}\/\d{4,}(-R\d+)?$/i.test(storedCode)) return storedCode;
  const legacyMatch = storedCode.match(/^INV-(\d{4})-(\d{4,})(-R\d+)?$/i);
  if (!legacyMatch) return storedCode;
  const seq = legacyMatch[2];
  const rev = legacyMatch[3] || '';
  const fy = getFinancialYear(invoiceDate || `${legacyMatch[1]}-06-01T00:00:00Z`);
  return `DS/${fy}/${seq}${rev}`;
}

/**
 * Generates a new-format invoice code for a fresh invoice.
 * Continues from the given sequence number (no restart, no gaps).
 */
export function generateNewInvoiceCode(seq: number, invoiceDate: Date | string = new Date()): string {
  const safeSeq = Math.max(1, Math.floor(Number(seq) || 1));
  const fy = getFinancialYear(invoiceDate);
  return `DS/${fy}/${String(safeSeq).padStart(4, '0')}`;
}

/**
 * Returns additional invoice_code ILIKE search patterns so searching by new display
 * format (e.g. "DS/2026-27/0066") also matches legacy stored codes ("INV-2026-0066").
 */
export function getInvoiceSearchPatterns(rawQuery: string): string[] {
  const q = rawQuery.trim();
  if (!q) return [];
  const patterns = [`%${q}%`];
  const dsMatch = q.match(/^DS\/(?:\d{4}-\d{2}\/)?(\d{1,})(-R\d+)?$/i);
  if (dsMatch) {
    const padded = dsMatch[1].length < 4 ? dsMatch[1].padStart(4, '0') : dsMatch[1];
    const rev = dsMatch[2] || '';
    patterns.push(`%-${padded}${rev}%`);
  }
  return patterns;
}

/**
 * Replaces path-unsafe characters (e.g. "/") in an invoice code for file downloads/shares.
 */
export function sanitizeInvoiceFilename(code: string): string {
  return (code || 'Invoice').replace(/[/\\:*?"<>|]/g, '-');
}

/**
 * Validates a payment amount against the invoice grand total.
 * Enforces non-negative and <= grandTotal constraints.
 */
export function validatePaymentAmount(amount: number, grandTotal: number): { isValid: boolean; error?: string } {
  const roundedAmount = roundMoney(amount);
  const roundedTotal = roundMoney(grandTotal);

  if (isNaN(roundedAmount) || roundedAmount < 0) {
    return { isValid: false, error: 'Payment amount cannot be negative.' };
  }
  if (roundedAmount > roundedTotal) {
    return {
      isValid: false,
      error: `Amount cannot exceed grand total of ₹${roundedTotal.toFixed(2)}`
    };
  }
  return { isValid: true };
}

/**
 * Validates the discount amount against pre-discount total (subtotal + tax).
 * Enforces non-negative and <= subtotalWithTax constraints.
 */
export function validateDiscount(discount: number, subtotalWithTax: number): { isValid: boolean; error?: string } {
  const d = Number(discount);
  const total = roundMoney(Number(subtotalWithTax) || 0);

  if (isNaN(d) || d < 0) {
    return { isValid: false, error: 'Discount cannot be negative.' };
  }
  if (roundMoney(d) > total) {
    return {
      isValid: false,
      error: `Discount cannot exceed total amount of ₹${total.toFixed(2)}`
    };
  }
  return { isValid: true };
}


/**
 * Derives the UI payment status label and badge type from amount_paid and grand_total.
 */
export function derivePaymentStatus(amountPaid: number, grandTotal: number): 'paid' | 'partial' | 'unpaid' {
  const paid = roundMoney(Number(amountPaid) || 0);
  const total = roundMoney(Number(grandTotal) || 0);

  if (total === 0) return 'paid';
  if (paid >= total) return 'paid';
  if (paid > 0) return 'partial';
  return 'unpaid';
}

export interface ItemizedBillLine {
  quantity: number;
  unit_price: number;
  tax_percent: number;
}

/**
 * Calculates pre-tax subtotal from per-line quantity and edited unit price.
 */
export function calculateItemizedSubtotal(items: { quantity: number; unit_price: number }[]): number {
  if (!items || items.length === 0) return 0;
  return roundMoney(items.reduce((sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unit_price) || 0), 0));
}

/**
 * Calculates total tax amount by summing each line's independent tax calculation:
 * sum(qty * price * (tax_percent / 100))
 */
export function calculateItemizedTaxAmount(items: ItemizedBillLine[]): number {
  if (!items || items.length === 0) return 0;
  return roundMoney(items.reduce((sum, item) => {
    const lineSubtotal = (Number(item.quantity) || 0) * (Number(item.unit_price) || 0);
    const lineTax = lineSubtotal * ((Number(item.tax_percent) || 0) / 100);
    return sum + lineTax;
  }, 0));
}

/**
 * Calculates itemized grand total: Pre-GST proportional discount + per-line GST,
 * then rounded to the nearest Re 1.
 */
export function calculateItemizedGrandTotal(
  items: ItemizedBillLine[],
  discount = 0,
  discountType: DiscountType = 'flat'
): number {
  return calculateBillingTotals({ items, discount, discountType }).grandTotal;
}

export interface BillingTotalsParams {
  partsTotal?: number;
  labourCharge?: number;
  taxPercent?: number;
  discount?: number;
  discountType?: DiscountType;
  items?: ItemizedBillLine[];
  taxRegime?: BillingTaxRegime;
}

export interface BillingTotalsResult {
  subtotal: number;
  taxAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  discount: number;
  discountType: DiscountType;
  discountValue: number;
  exactTotal: number;
  roundOff: number;
  grandTotal: number;
}

/**
 * Single source of truth for unified billing calculations across web admin and mobile app.
 * Pre-GST discount (flat or percent) is allocated proportionally across taxable lines
 * before computing GST, and paise-only rounding is applied to the nearest Re 1.
 */
export function calculateBillingTotals(params: BillingTotalsParams): BillingTotalsResult {
  const discountType: DiscountType = params.discountType === 'percent' ? 'percent' : 'flat';
  const discountValue = Math.max(0, roundMoney(Number(params.discount) || 0));
  const taxRegime = params.taxRegime || 'intra_state';
  const isIntra = taxRegime === 'intra' || taxRegime === 'intra_state';

  if (params.items && params.items.length > 0) {
    const grossTaxables = params.items.map((it) =>
      roundMoney((Number(it.quantity) || 0) * (Number(it.unit_price) || 0))
    );
    const subtotal = roundMoney(grossTaxables.reduce((s, v) => s + v, 0));
    const billDiscount = computePreGstDiscountAmount(subtotal, discountValue, discountType);
    const lineDiscounts = allocatePreGstDiscount(grossTaxables, billDiscount);

    let cgst = 0;
    let sgst = 0;
    let igst = 0;

    params.items.forEach((it, idx) => {
      const netTaxable = roundMoney(Math.max(0, grossTaxables[idx] - lineDiscounts[idx]));
      const taxPct = Math.max(0, Number(it.tax_percent) || 0);
      const lineTax = roundMoney(netTaxable * (taxPct / 100));
      if (isIntra) {
        const half = roundMoney(lineTax / 2);
        cgst = roundMoney(cgst + half);
        sgst = roundMoney(sgst + roundMoney(lineTax - half));
      } else {
        igst = roundMoney(igst + lineTax);
      }
    });

    const taxAmount = roundMoney(cgst + sgst + igst);
    const effectiveDiscount = roundMoney(lineDiscounts.reduce((s, v) => s + v, 0));
    const exactTotal = roundMoney(Math.max(0, subtotal - effectiveDiscount + taxAmount));
    const { grandTotal, roundOff } = roundToNearestRupee(exactTotal);

    return {
      subtotal,
      taxAmount,
      cgst,
      sgst,
      igst,
      discount: effectiveDiscount,
      discountType,
      discountValue,
      exactTotal,
      roundOff,
      grandTotal,
    };
  }

  const parts = Number(params.partsTotal) || 0;
  const labour = Number(params.labourCharge) || 0;
  const taxPct = Math.max(0, Number(params.taxPercent) || 0);
  const subtotal = roundMoney(Math.max(0, parts + labour));
  const billDiscount = Math.min(subtotal, computePreGstDiscountAmount(subtotal, discountValue, discountType));
  const netTaxable = roundMoney(Math.max(0, subtotal - billDiscount));
  const taxAmount = roundMoney(netTaxable * (taxPct / 100));
  const cgst = isIntra ? roundMoney(taxAmount / 2) : 0;
  const sgst = isIntra ? roundMoney(taxAmount - cgst) : 0;
  const igst = isIntra ? 0 : taxAmount;
  const exactTotal = roundMoney(Math.max(0, subtotal - billDiscount + taxAmount));
  const { grandTotal, roundOff } = roundToNearestRupee(exactTotal);

  return {
    subtotal,
    taxAmount,
    cgst,
    sgst,
    igst,
    discount: billDiscount,
    discountType,
    discountValue,
    exactTotal,
    roundOff,
    grandTotal,
  };
}


export interface LineItem {
  id: string;
  qty: number;
  rate: number;
  taxPct: number;
}

export type BillingTaxRegime = 'intra' | 'inter' | 'intra_state' | 'inter_state' | 'legacy';

export interface CalculatedLine {
  subtotal: number;
  taxAmount: number;
  lineTotal: number;
}

export interface BillRecalcResult {
  items: (LineItem & CalculatedLine)[];
  billSubtotal: number;
  discount: number;
  cgst: number;
  sgst: number;
  igst: number;
  billTax: number;
  exactTotal: number;
  roundOff: number;
  grandTotal: number;
}

/**
 * 1.1 Forward calculation
 * Computes subtotal, taxAmount, and lineTotal from qty, rate, and taxPct.
 */
export function forwardCalcLine(item: LineItem): CalculatedLine {
  const qty = Math.max(0, Number(item.qty) || 0);
  const rate = Math.max(0, Number(item.rate) || 0);
  const taxPct = Math.max(0, Number(item.taxPct) || 0);

  const subtotal = roundMoney(qty * rate);
  const taxAmount = roundMoney(subtotal * (taxPct / 100));
  const lineTotal = roundMoney(subtotal + taxAmount);

  return { subtotal, taxAmount, lineTotal };
}

/**
 * 1.2 Reverse calculation — editing a single row's Line Total
 * Given a target newLineTotal with qty and taxPct held fixed:
 * Reverse-calculates pre-tax rate (rounded to 2 decimal places),
 * subtotal, and taxAmount.
 */
export function reverseCalcLineFromTotal(
  item: LineItem,
  newLineTotal: number
): LineItem & CalculatedLine {
  const qty = Math.max(0.0001, Number(item.qty) || 1);
  const taxPct = Math.max(0, Number(item.taxPct) || 0);
  const targetTotal = Math.max(0, roundMoney(Number(newLineTotal) || 0));

  // Reverse rate formula: rate = targetTotal / (qty * (1 + taxPct / 100))
  // Round rate to 2 decimal places before computing dependent figures
  const rawRate = targetTotal / (qty * (1 + taxPct / 100));
  const rate = roundMoney(Math.max(0, rawRate));

  const subtotal = roundMoney(rate * qty);
  const taxAmount = roundMoney(Math.max(0, targetTotal - subtotal));
  const lineTotal = roundMoney(subtotal + taxAmount);

  return {
    ...item,
    qty: Number(item.qty) || 1,
    rate,
    taxPct,
    subtotal,
    taxAmount,
    lineTotal,
  };
}

/**
 * Re-runs bill-level rollups from line items, tax regime, and optional pre-GST discount.
 */
export function recalcBill(
  items: LineItem[],
  taxRegime: BillingTaxRegime = 'intra_state',
  discountOpts?: { discount?: number; discountType?: DiscountType }
): BillRecalcResult {
  const grossTaxables = items.map((it) =>
    roundMoney((Math.max(0, Number(it.qty) || 0)) * (Math.max(0, Number(it.rate) || 0)))
  );
  const billSubtotal = roundMoney(grossTaxables.reduce((acc, v) => acc + v, 0));
  const discountType: DiscountType = discountOpts?.discountType === 'percent' ? 'percent' : 'flat';
  const rawDisc = Math.max(0, roundMoney(Number(discountOpts?.discount) || 0));
  const targetDisc = computePreGstDiscountAmount(billSubtotal, rawDisc, discountType);
  const lineDiscounts = allocatePreGstDiscount(grossTaxables, targetDisc);
  const isIntra = taxRegime === 'intra' || taxRegime === 'intra_state';

  let cgst = 0;
  let sgst = 0;
  let igst = 0;

  const computedItems = items.map((it, idx) => {
    const subtotal = grossTaxables[idx];
    const netTaxable = roundMoney(Math.max(0, subtotal - lineDiscounts[idx]));
    const taxPct = Math.max(0, Number(it.taxPct) || 0);
    const taxAmount = roundMoney(netTaxable * (taxPct / 100));
    if (isIntra) {
      const half = roundMoney(taxAmount / 2);
      cgst = roundMoney(cgst + half);
      sgst = roundMoney(sgst + roundMoney(taxAmount - half));
    } else {
      igst = roundMoney(igst + taxAmount);
    }
    return {
      ...it,
      subtotal,
      taxAmount,
      lineTotal: roundMoney(netTaxable + taxAmount),
    };
  });

  const billDiscount = roundMoney(lineDiscounts.reduce((acc, v) => acc + v, 0));
  const billTax = roundMoney(cgst + sgst + igst);
  const exactTotal = roundMoney(Math.max(0, billSubtotal - billDiscount + billTax));
  const { grandTotal, roundOff } = roundToNearestRupee(exactTotal);

  return {
    items: computedItems,
    billSubtotal,
    discount: billDiscount,
    cgst,
    sgst,
    igst,
    billTax,
    exactTotal,
    roundOff,
    grandTotal,
  };
}

/**
 * 1.3 Reverse calculation — editing the overall Grand Total
 * Uses proportional scaling across all line items, then applies §1.4 Silent Reconciliation
 * on the last line item's tax amount so billSubtotal + billTax === newGrandTotal exactly.
 */
export function reverseCalcBillFromGrandTotal(
  items: LineItem[],
  newGrandTotal: number,
  taxRegime: BillingTaxRegime = 'intra_state'
): BillRecalcResult {
  const targetGrandTotal = Math.max(0, roundMoney(Number(newGrandTotal) || 0));

  if (!items || items.length === 0) {
    return {
      items: [],
      billSubtotal: 0,
      discount: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      billTax: 0,
      exactTotal: 0,
      roundOff: 0,
      grandTotal: 0,
    };
  }

  // Single item case: exactly collapses to reverseCalcLineFromTotal
  if (items.length === 1) {
    const single = reverseCalcLineFromTotal(items[0], targetGrandTotal);
    const billSubtotal = single.subtotal;
    const billTax = single.taxAmount;
    const grandTotal = single.lineTotal;

    const isIntra = taxRegime === 'intra' || taxRegime === 'intra_state';
    const cgst = isIntra ? roundMoney(billTax / 2) : 0;
    const sgst = isIntra ? roundMoney(billTax - cgst) : 0;
    const igst = isIntra ? 0 : billTax;

    return {
      items: [single],
      billSubtotal,
      discount: 0,
      cgst,
      sgst,
      igst,
      billTax,
      exactTotal: grandTotal,
      roundOff: 0,
      grandTotal,
    };
  }

  // Multi-item case: proportional scaling
  const currentBill = recalcBill(items, taxRegime);
  const oldGrandTotal = currentBill.grandTotal;

  let scaledItems: (LineItem & CalculatedLine)[];

  if (oldGrandTotal <= 0) {
    // Distribute equally across items if old total was 0
    const equalShare = targetGrandTotal / items.length;
    scaledItems = items.map((it) => reverseCalcLineFromTotal(it, equalShare));
  } else {
    const scaleFactor = targetGrandTotal / oldGrandTotal;
    scaledItems = items.map((it) => {
      const oldLineTotal = forwardCalcLine(it).lineTotal;
      const newLineTotal = oldLineTotal * scaleFactor;
      return reverseCalcLineFromTotal(it, newLineTotal);
    });
  }

  // §1.4 Silent reconciliation:
  // Re-sum post-rounding and adjust last line item's taxAmount by residual paise difference
  const prelimSubtotal = roundMoney(
    scaledItems.reduce((acc, it) => acc + it.subtotal, 0)
  );
  const prelimTax = roundMoney(
    scaledItems.reduce((acc, it) => acc + it.taxAmount, 0)
  );
  const prelimGrandTotal = roundMoney(prelimSubtotal + prelimTax);
  const diff = roundMoney(targetGrandTotal - prelimGrandTotal);

  if (diff !== 0 && scaledItems.length > 0) {
    const lastIdx = scaledItems.length - 1;
    const last = scaledItems[lastIdx];
    const adjustedTax = roundMoney(Math.max(0, last.taxAmount + diff));
    scaledItems[lastIdx] = {
      ...last,
      taxAmount: adjustedTax,
      lineTotal: roundMoney(last.subtotal + adjustedTax),
    };
  }

  const billSubtotal = roundMoney(
    scaledItems.reduce((acc, it) => acc + it.subtotal, 0)
  );
  const billTax = roundMoney(
    scaledItems.reduce((acc, it) => acc + it.taxAmount, 0)
  );
  const grandTotal = roundMoney(billSubtotal + billTax);

  const isIntra = taxRegime === 'intra' || taxRegime === 'intra_state';
  const cgst = isIntra ? roundMoney(billTax / 2) : 0;
  const sgst = isIntra ? roundMoney(billTax - cgst) : 0;
  const igst = isIntra ? 0 : billTax;

  return {
    items: scaledItems,
    billSubtotal,
    discount: 0,
    cgst,
    sgst,
    igst,
    billTax,
    exactTotal: grandTotal,
    roundOff: 0,
    grandTotal,
  };
}

/**
 * Converts a numeric amount to Indian English currency words.
 * Handles Indian numbering denominations: Crores, Lakhs, Thousands, Hundreds.
 * Example: 894 -> "Eight Hundred Ninety Four Rupees Only"
 * Example: 12500.50 -> "Twelve Thousand Five Hundred Rupees and Fifty Paise Only"
 */
export function amountToWordsIndian(amount: number): string {
  if (isNaN(amount) || amount === null || amount === undefined) return 'Zero Rupees Only';
  const rounded = roundMoney(amount);
  if (rounded === 0) return 'Zero Rupees Only';
  if (rounded < 0) return 'Minus ' + amountToWordsIndian(Math.abs(rounded));

  const integerPart = Math.floor(rounded);
  const paisePart = Math.round((rounded - integerPart) * 100);

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen'
  ];

  const tens = [
    '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'
  ];

  function convertTwoDigits(num: number): string {
    if (num === 0) return '';
    if (num < 20) return ones[num];
    const t = tens[Math.floor(num / 10)];
    const o = ones[num % 10];
    return o ? `${t} ${o}` : t;
  }

  function convertThreeDigits(num: number): string {
    const h = Math.floor(num / 100);
    const rem = num % 100;
    const hStr = h > 0 ? `${ones[h]} Hundred` : '';
    const remStr = convertTwoDigits(rem);
    if (hStr && remStr) return `${hStr} ${remStr}`;
    return hStr || remStr;
  }

  let n = integerPart;
  const parts: string[] = [];

  const crores = Math.floor(n / 10000000);
  n %= 10000000;

  const lakhs = Math.floor(n / 100000);
  n %= 100000;

  const thousands = Math.floor(n / 1000);
  n %= 1000;

  const remainder = n;

  if (crores > 0) {
    parts.push(`${convertTwoDigits(crores)} Crore`);
  }
  if (lakhs > 0) {
    parts.push(`${convertTwoDigits(lakhs)} Lakh`);
  }
  if (thousands > 0) {
    parts.push(`${convertTwoDigits(thousands)} Thousand`);
  }
  if (remainder > 0) {
    parts.push(convertThreeDigits(remainder));
  }

  const rupeeString = parts.length > 0 ? parts.join(' ') + ' Rupees' : 'Zero Rupees';
  const paiseString = paisePart > 0 ? ` and ${convertTwoDigits(paisePart)} Paise` : '';

  return `${rupeeString}${paiseString} Only`;
}

/**
 * Formats an invoice code sequentially based on financial / calendar year:
 * e.g., seq=42, year=2026 -> "INV-2026-0042"
 */
export function generateLegacyInvoiceCode(seqVal: number, year: number = new Date().getFullYear()): string {
  const safeSeq = Math.max(1, Math.floor(Number(seqVal) || 1));
  const pad = String(safeSeq).padStart(4, '0');
  return `INV-${year}-${pad}`;
}

/**
 * Formats a date string/timestamp strictly in Indian Standard Time (Asia/Kolkata).
 * DD/MM/YYYY
 */
export function formatDateKolkata(dateInput: string | Date | number): string {
  try {
    const d = typeof dateInput === 'string' || typeof dateInput === 'number' ? new Date(dateInput) : dateInput;
    if (isNaN(d.getTime())) return String(dateInput);
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(d);
  } catch {
    return String(dateInput);
  }
}

/**
 * Formats serial numbers for invoice line items:
 * - Trims whitespace
 * - If missing or empty, returns "—"
 * - If multiple, preserves comma-separated list
 */
export function formatInvoiceSerial(serialNumber?: string | null): string {
  if (!serialNumber || !serialNumber.trim()) return '—';
  return serialNumber.trim();
}

export interface MoneyReceiptData {
  receiptCode?: string | null;
  invoiceCode: string;
  customerName: string;
  customerContact?: string | null;
  paymentAmount: number;
  paymentMethod: string;
  paymentReference?: string | null;
  paymentNotes?: string | null;
  grandTotal: number;
  amountPaidBefore: number;
  balanceDueAfter: number;
  paidAt?: string | Date | null;
}

function escapeReceiptHtml(value: string | null | undefined): string {
  if (!value) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatReceiptDateIST(dateInput?: string | Date | null): string {
  const d = dateInput ? new Date(dateInput) : new Date();
  if (isNaN(d.getTime())) return String(dateInput || '');
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Generates unified Money Receipt HTML shared across Web Admin and Mobile Expo prints/reprints.
 * Uses persisted database `receipt_code` (RCPT/YYYY-YY/NNNN) and authoritative post-payment balances.
 */
export function generateMoneyReceiptHtml(data: MoneyReceiptData): string {
  const c = GRAVITAS_TOKENS.color;
  const formattedInvCode = formatInvoiceCode(data.invoiceCode, data.paidAt || undefined);
  const receiptNo = escapeReceiptHtml((data.receiptCode || '').trim() || 'PENDING');
  const safeInv = escapeReceiptHtml(formattedInvCode);
  const safeCustomer = escapeReceiptHtml(data.customerName);
  const safeContact = escapeReceiptHtml(data.customerContact) || 'N/A';
  const safeMethod = escapeReceiptHtml(data.paymentMethod || 'Cash');
  const safePayRef = escapeReceiptHtml(data.paymentReference);
  const safeNotes = escapeReceiptHtml(data.paymentNotes);
  const dateStr = escapeReceiptHtml(formatReceiptDateIST(data.paidAt));

  const amt = roundMoney(Number(data.paymentAmount) || 0);
  const total = roundMoney(Number(data.grandTotal) || 0);
  const before = roundMoney(Number(data.amountPaidBefore) || 0);
  const balance = Math.max(0, roundMoney(Number(data.balanceDueAfter) || 0));

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8"/>
  <title>Money Receipt - ${receiptNo}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; padding: 32px; color: ${c.text.primary}; margin: 0; }
    .receipt-container { max-width: 600px; margin: 0 auto; border: 1px solid ${c.border.default}; padding: 28px; border-radius: 8px; background: #FFFFFF; }
    .header { text-align: center; margin-bottom: 24px; border-bottom: 2px solid ${c.border.default}; padding-bottom: 16px; }
    .title { font-size: 22px; font-weight: bold; margin: 0; letter-spacing: 1.5px; text-transform: uppercase; color: ${c.text.primary}; }
    .subtitle { font-size: 13px; color: ${c.text.secondary}; margin-top: 4px; }
    .details-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 24px; }
    .detail-label { color: ${c.text.muted}; font-size: 11px; text-transform: uppercase; letter-spacing: 0.4px; }
    .detail-value { font-weight: bold; margin-top: 2px; font-size: 14px; color: ${c.text.primary}; word-break: break-word; }
    .amount-box { background: ${c.canvas.subtle}; padding: 18px; border-radius: 8px; text-align: center; margin-bottom: 24px; border: 1px solid ${c.border.default}; }
    .amount-title { font-size: 12px; color: ${c.text.secondary}; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 4px; }
    .amount-value { font-size: 30px; font-weight: bold; color: ${c.status.success.text}; }
    .summary-box { border-top: 1px dashed ${c.border.control}; padding-top: 16px; font-size: 14px; }
    .summary-row { display: flex; justify-content: space-between; margin-bottom: 8px; padding-bottom: 8px; border-bottom: 1px solid ${c.canvas.subtle}; }
    .summary-row:last-child { border-bottom: none; margin-bottom: 0; }
    .summary-row.total { font-weight: bold; font-size: 15px; border-top: 1px solid ${c.text.primary}; padding-top: 10px; }
    .footer { text-align: center; margin-top: 28px; font-size: 11px; color: ${c.text.muted}; }
    .signature { margin-top: 44px; display: flex; justify-content: space-between; gap: 24px; }
    .sig-line { width: 160px; border-top: 1px solid ${c.text.primary}; text-align: center; padding-top: 6px; font-size: 12px; color: ${c.text.secondary}; }
    @media print {
      body { padding: 0; }
      .receipt-container { border: none; }
    }
  </style>
</head>
<body>
  <div class="receipt-container">
    <div class="header">
      <h1 class="title">MONEY RECEIPT</h1>
      <div class="subtitle">Digital Solution - Repair &amp; Service</div>
    </div>

    <div class="details-grid">
      <div>
        <div class="detail-label">Receipt No</div>
        <div class="detail-value">${receiptNo}</div>
      </div>
      <div>
        <div class="detail-label">Date (IST)</div>
        <div class="detail-value">${dateStr}</div>
      </div>
      <div>
        <div class="detail-label">Customer Name</div>
        <div class="detail-value">${safeCustomer}</div>
      </div>
      <div>
        <div class="detail-label">Phone</div>
        <div class="detail-value">${safeContact}</div>
      </div>
      <div>
        <div class="detail-label">Invoice Reference</div>
        <div class="detail-value">${safeInv}</div>
      </div>
      <div>
        <div class="detail-label">Payment Mode</div>
        <div class="detail-value">${safeMethod}${safePayRef ? ' (' + safePayRef + ')' : ''}</div>
      </div>
    </div>

    <div class="amount-box">
      <div class="amount-title">Amount Received</div>
      <div class="amount-value">&#8377;${amt.toFixed(2)}</div>
    </div>

    <div class="summary-box">
      <div class="summary-row">
        <span>Total Bill Amount:</span>
        <span>&#8377;${total.toFixed(2)}</span>
      </div>
      <div class="summary-row">
        <span>Previously Paid:</span>
        <span>&#8377;${before.toFixed(2)}</span>
      </div>
      <div class="summary-row">
        <span>Payment Received:</span>
        <span style="color: ${c.status.success.text}; font-weight: bold;">&#8377;${amt.toFixed(2)}</span>
      </div>
      <div class="summary-row total">
        <span>Remaining Balance:</span>
        <span style="color: ${balance > 0 ? c.status.danger.text : c.status.success.text};">&#8377;${balance.toFixed(2)}</span>
      </div>
    </div>

    ${safeNotes ? `<div style="margin-top: 16px; font-size: 13px; color: ${c.text.secondary};"><strong>Notes:</strong> ${safeNotes}</div>` : ''}

    <div class="signature">
      <div class="sig-line">Customer Signature</div>
      <div class="sig-line">Authorized Signatory</div>
    </div>

    <div class="footer">
      This is a computer-generated receipt and does not require a physical signature.
    </div>
  </div>
</body>
</html>`;
}

export interface StatementInvoiceInput {
  id: string;
  invoice_code: string;
  grand_total: number;
  amount_paid?: number;
  status: string;
  created_at: string;
  jobCode?: string | null;
}

export interface StatementPaymentInput {
  id: string;
  invoice_id: string;
  amount: number;
  payment_method: string;
  reference_number?: string | null;
  receipt_code?: string | null;
  notes?: string | null;
  created_at: string;
}

export interface CustomerStatementInput {
  customer: {
    name: string;
    phone?: string | null;
    email?: string | null;
    gstin?: string | null;
    address?: string | null;
  };
  invoices: StatementInvoiceInput[];
  payments: StatementPaymentInput[];
}

/**
 * Formats a timestamp strictly in Asia/Kolkata (IST) for statements & spreadsheets.
 */
export function formatDateTimeIST(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return '—';
  const d = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
  if (isNaN(d.getTime())) return String(dateStr);
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    }).format(d);
  } catch {
    return d.toISOString();
  }
}

function formatDateOnlyIST(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return '—';
  const d = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
  if (isNaN(d.getTime())) return String(dateStr);
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Kolkata',
    }).format(d);
  } catch {
    return d.toISOString().split('T')[0];
  }
}

/**
 * Generates an A4 printable chronological Customer Ledger Statement HTML document.
 * Excludes cancelled, amended, and draft invoices as well as any wallet events.
 */
export function generateCustomerStatementHtml(data: CustomerStatementInput): string {
  const c = GRAVITAS_TOKENS.color;
  const escapeHtml = (value: string) =>
    String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const activeInvoices = (data.invoices || []).filter(
    (inv) => !isInvoiceExcludedFromTotals(inv.status, { excludeDraft: true })
  );
  const invById = new Map<string, StatementInvoiceInput>();
  activeInvoices.forEach((inv) => invById.set(inv.id, inv));

  type LedgerEntry = {
    ts: number;
    kindOrder: number; // 0 = debit invoice, 1 = credit payment
    id: string;
    dateIso: string;
    voucher: string;
    particulars: string;
    debit: number;
    credit: number;
  };

  const entries: LedgerEntry[] = [];

  activeInvoices.forEach((inv) => {
    const amt = roundMoney(Number(inv.grand_total) || 0);
    const code = formatInvoiceCode(inv.invoice_code, inv.created_at) || inv.invoice_code || '—';
    const particulars = inv.jobCode
      ? `Repair Job Invoice (Job: ${inv.jobCode})`
      : 'Counter Sale Tax Invoice';
    entries.push({
      ts: new Date(inv.created_at).getTime() || 0,
      kindOrder: 0,
      id: `inv-${inv.id}`,
      dateIso: inv.created_at,
      voucher: code,
      particulars,
      debit: amt,
      credit: 0,
    });
  });

  (data.payments || []).forEach((p) => {
    const inv = invById.get(p.invoice_id);
    if (!inv) return; // Exclude payments belonging to cancelled/amended/draft invoices
    const amt = roundMoney(Number(p.amount) || 0);
    const invCode = formatInvoiceCode(inv.invoice_code, inv.created_at) || inv.invoice_code;
    const voucher = p.receipt_code || p.reference_number || p.payment_method || 'Receipt';
    const parts: string[] = [`Payment for ${invCode} (${p.payment_method || 'Cash'})`];
    if (p.receipt_code && p.reference_number) parts.push(`Ref: ${p.reference_number}`);
    if (p.notes) parts.push(p.notes);

    entries.push({
      ts: new Date(p.created_at).getTime() || 0,
      kindOrder: 1,
      id: `pay-${p.id}`,
      dateIso: p.created_at,
      voucher,
      particulars: parts.join(' — '),
      debit: 0,
      credit: amt,
    });
  });

  entries.sort((a, b) => {
    if (a.ts !== b.ts) return a.ts - b.ts;
    if (a.kindOrder !== b.kindOrder) return a.kindOrder - b.kindOrder;
    return a.id.localeCompare(b.id);
  });

  let totalBilled = 0;
  let totalPaid = 0;
  let runningBalance = 0;

  const rowsHtml = entries.length > 0
    ? entries.map((e) => {
        totalBilled = roundMoney(totalBilled + e.debit);
        totalPaid = roundMoney(totalPaid + e.credit);
        runningBalance = roundMoney(runningBalance + e.debit - e.credit);
        const balStr =
          runningBalance > 0
            ? `&#8377;${runningBalance.toFixed(2)} Dr`
            : runningBalance < 0
              ? `&#8377;${Math.abs(runningBalance).toFixed(2)} Cr`
              : `&#8377;0.00`;

        return `<tr>
          <td>${escapeHtml(formatDateTimeIST(e.dateIso))}</td>
          <td class="mono">${escapeHtml(e.voucher)}</td>
          <td>${escapeHtml(e.particulars)}</td>
          <td class="num">${e.debit > 0 ? `&#8377;${e.debit.toFixed(2)}` : '—'}</td>
          <td class="num credit">${e.credit > 0 ? `&#8377;${e.credit.toFixed(2)}` : '—'}</td>
          <td class="num strong">${balStr}</td>
        </tr>`;
      }).join('\n')
    : `<tr><td colspan="6" style="text-align:center; padding: 20px; color: ${c.text.muted};">No active invoices or payment entries recorded for this customer.</td></tr>`;

  const closingBalance = roundMoney(totalBilled - totalPaid);
  const periodLabel = entries.length > 0
    ? `${formatDateOnlyIST(entries[0].dateIso)} to ${formatDateOnlyIST(entries[entries.length - 1].dateIso)}`
    : 'No Transactions';
  const generatedIst = formatDateTimeIST(new Date());

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Customer Statement - ${escapeHtml(data.customer.name)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', Arial, sans-serif;
      color: ${c.text.primary};
      background: #ffffff;
      margin: 0;
      padding: 0;
      font-size: 11px;
      line-height: 1.45;
    }
    .sheet { width: 100%; max-width: 794px; margin: 0 auto; }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #0B1F6B;
      padding-bottom: 10px;
      margin-bottom: 12px;
    }
    .brand-name { font-size: 20px; font-weight: 800; color: #0B1F6B; letter-spacing: 0.4px; margin: 0; }
    .brand-sub { font-size: 10px; color: ${c.text.secondary}; margin-top: 2px; }
    .doc-meta { text-align: right; }
    .doc-title { font-size: 15px; font-weight: 800; color: #0B1F6B; text-transform: uppercase; letter-spacing: 1px; margin: 0; }
    .doc-sub { font-size: 10px; color: ${c.text.secondary}; margin-top: 3px; }
    .cust-box {
      background: ${c.canvas.subtle};
      border: 1px solid ${c.border.default};
      border-radius: 6px;
      padding: 10px 12px;
      margin-bottom: 12px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px 16px;
    }
    .lbl { font-size: 9px; font-weight: 700; text-transform: uppercase; color: ${c.text.muted}; letter-spacing: 0.5px; }
    .val { font-size: 11px; font-weight: 600; color: ${c.text.primary}; }
    .summary-strip {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      margin-bottom: 14px;
    }
    .sum-card {
      border: 1px solid ${c.border.default};
      border-radius: 6px;
      padding: 8px 12px;
      background: #ffffff;
    }
    .sum-val { font-size: 15px; font-weight: 800; margin-top: 2px; font-family: monospace; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th {
      background: #0B1F6B;
      color: #ffffff;
      font-size: 9.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      padding: 7px 6px;
      text-align: left;
      border: 1px solid #0B1F6B;
    }
    th.num, td.num { text-align: right; font-family: monospace; white-space: nowrap; }
    td {
      padding: 6px;
      border: 1px solid ${c.border.default};
      vertical-align: top;
      font-size: 10.5px;
    }
    tbody tr:nth-child(even) { background: #F8FAFC; }
    td.mono { font-family: monospace; font-weight: 600; white-space: nowrap; }
    td.credit { color: ${c.status.success.text}; font-weight: 600; }
    td.strong { font-weight: 700; }
    tfoot td {
      background: ${c.canvas.subtle};
      font-weight: 800;
      border-top: 2px solid #0B1F6B;
      padding: 7px 6px;
    }
    .footer {
      border-top: 1px solid ${c.border.default};
      padding-top: 8px;
      font-size: 9.5px;
      color: ${c.text.muted};
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <h1 class="brand-name">DIGITAL SOLUTION</h1>
        <div class="brand-sub">Rangirkhari, Tarani Road, Silchar-788005, Cachar, Assam</div>
        <div class="brand-sub">Ph: 7002204047 / 7002611748 &nbsp;|&nbsp; Email: digitalsolutionsilchar@gmail.com</div>
      </div>
      <div class="doc-meta">
        <div class="doc-title">Customer Account Statement</div>
        <div class="doc-sub">Period (IST): ${escapeHtml(periodLabel)}</div>
        <div class="doc-sub">Generated (IST): ${escapeHtml(generatedIst)}</div>
      </div>
    </div>

    <div class="cust-box">
      <div>
        <div class="lbl">Customer Name</div>
        <div class="val">${escapeHtml(data.customer.name || 'Customer')}</div>
      </div>
      <div>
        <div class="lbl">Phone</div>
        <div class="val">${escapeHtml(data.customer.phone || '—')}</div>
      </div>
      <div>
        <div class="lbl">Address</div>
        <div class="val">${escapeHtml(data.customer.address || '—')}</div>
      </div>
      <div>
        <div class="lbl">GSTIN / Email</div>
        <div class="val">${escapeHtml(data.customer.gstin || '—')}${data.customer.email ? ` &nbsp;|&nbsp; ${escapeHtml(data.customer.email)}` : ''}</div>
      </div>
    </div>

    <div class="summary-strip">
      <div class="sum-card">
        <div class="lbl">Total Billed</div>
        <div class="sum-val">&#8377;${totalBilled.toFixed(2)}</div>
      </div>
      <div class="sum-card">
        <div class="lbl">Total Paid</div>
        <div class="sum-val" style="color: ${c.status.success.text};">&#8377;${totalPaid.toFixed(2)}</div>
      </div>
      <div class="sum-card">
        <div class="lbl">Closing Balance</div>
        <div class="sum-val" style="color: ${closingBalance > 0 ? c.status.danger.text : c.status.success.text};">&#8377;${closingBalance.toFixed(2)}</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width: 17%;">Date (IST)</th>
          <th style="width: 18%;">Voucher / Ref</th>
          <th style="width: 31%;">Particulars</th>
          <th class="num" style="width: 11%;">Debit</th>
          <th class="num" style="width: 11%;">Credit</th>
          <th class="num" style="width: 12%;">Balance</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
      <tfoot>
        <tr>
          <td colspan="3" style="text-align: right;">Totals</td>
          <td class="num">&#8377;${totalBilled.toFixed(2)}</td>
          <td class="num credit">&#8377;${totalPaid.toFixed(2)}</td>
          <td class="num">${closingBalance > 0 ? `&#8377;${closingBalance.toFixed(2)} Dr` : closingBalance < 0 ? `&#8377;${Math.abs(closingBalance).toFixed(2)} Cr` : '&#8377;0.00'}</td>
        </tr>
      </tfoot>
    </table>

    <div class="footer">
      <span>Digital Solution &mdash; Certified Customer Statement</span>
      <span>Computer-generated statement (IST)</span>
    </div>
  </div>
</body>
</html>`;
}
