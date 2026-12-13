import {
  forwardCalcLine,
  parseNumericDraft,
  resolveTaxPercent,
  roundMoney,
} from "@repairshop/shared";

export interface SaleInvoiceLineForm {
  inventory_id: string;
  product_id: string | null;
  item_name: string;
  quantity: number;
  quantity_input?: string;
  rate_input: string;
  amount_input: string;
  line_total_input?: string;
  serial_number: string;
  selected_serial_ids?: string[];
  selected_serial_numbers?: string[];
  hsn_code: string;
  tax_percent: number;
  tax_percent_input?: string;
  tax_mode: "exclusive" | "inclusive";
  is_rate_auto_derived?: boolean;
}

export function computeSaleLineTotals(
  item: Pick<
    SaleInvoiceLineForm,
    "quantity" | "quantity_input" | "rate_input" | "tax_percent" | "tax_percent_input" | "tax_mode"
  >
) {
  const qty = Math.max(0, parseNumericDraft(item.quantity_input ?? item.quantity, 0));
  const price = Math.max(0, parseNumericDraft(item.rate_input, 0));
  const taxRate = resolveTaxPercent(item.tax_percent_input ?? item.tax_percent, 18);

  if (item.tax_mode === "inclusive") {
    const lineTotal = roundMoney(qty * price);
    const subtotal = roundMoney(lineTotal / (1 + taxRate / 100));
    const taxAmount = roundMoney(Math.max(0, lineTotal - subtotal));
    return { subtotal, taxAmount, lineTotal, taxRate, qty, price };
  }

  const calc = forwardCalcLine({
    id: "line",
    qty,
    rate: price,
    taxPct: taxRate,
  });
  return {
    subtotal: calc.subtotal,
    taxAmount: calc.taxAmount,
    lineTotal: calc.lineTotal,
    taxRate,
    qty,
    price,
  };
}
