"use client";

import React from "react";
import { PlusCircle, Search, Package, Trash2, X } from "lucide-react";
import {
  formatCurrency,
  normalizeNumericBlur,
  parseNumericDraft,
  resolveTaxPercent,
  reverseCalcLineFromTotal,
  roundMoney,
  sanitizeNumericDraft,
} from "@repairshop/shared";
import { Input } from "@/components/common/Input";
import { SerialSelectionDropdown } from "@/components/inventory/SerialSelectionDropdown";
import { computeSaleLineTotals, type SaleInvoiceLineForm } from "@/utils/saleLineTotals";

export { computeSaleLineTotals, type SaleInvoiceLineForm };

export interface CatalogSearchEntry {
  id?: string;
  selling_rate?: number;
  purchase_rate?: number;
  name?: string;
  item_name?: string;
  sku?: string;
  quantity?: number;
  current_quantity?: number;
  [key: string]: unknown;
}

interface CatalogSearchProps {
  index: number;
  item: SaleInvoiceLineForm;
  error?: boolean;
  isSelectedFromCatalog: boolean;
  isActiveSearch: boolean;
  searchResults: CatalogSearchEntry[];
  isSearching: boolean;
  focusedResultIndex: number;
  setActiveItemSearchIndex: (idx: number | null) => void;
  setFocusedResultIndex: React.Dispatch<React.SetStateAction<number>>;
  onUpdateItem: (index: number, updates: Partial<SaleInvoiceLineForm>) => void;
  onSelectCatalogProduct: (index: number, inv: CatalogSearchEntry | null) => void;
  getProductName: (inv: CatalogSearchEntry) => string;
  getProductSKU: (inv: CatalogSearchEntry) => string;
  getProductStock: (inv: CatalogSearchEntry) => number;
}

function CatalogItemSearchInput({
  index,
  item,
  error,
  isSelectedFromCatalog,
  isActiveSearch,
  searchResults,
  isSearching,
  focusedResultIndex,
  setActiveItemSearchIndex,
  setFocusedResultIndex,
  onUpdateItem,
  onSelectCatalogProduct,
  getProductName,
  getProductSKU,
  getProductStock,
}: CatalogSearchProps) {
  return (
    <div className="relative">
      <div className="flex items-center gap-1">
        <div className="relative flex-1">
          <Input
            aria-label={`Item ${index + 1} Name`}
            placeholder="Search catalog or type custom item..."
            value={item.item_name}
            onChange={(e) => {
              onUpdateItem(index, {
                item_name: e.target.value,
                inventory_id: "",
                product_id: null,
              });
              setActiveItemSearchIndex(index);
            }}
            onFocus={() => setActiveItemSearchIndex(index)}
            onKeyDown={(e) => {
              if (!isActiveSearch) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                const maxIndex = item.item_name?.trim()
                  ? searchResults.length
                  : searchResults.length - 1;
                setFocusedResultIndex((prev) => Math.min(prev + 1, maxIndex));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setFocusedResultIndex((prev) => Math.max(prev - 1, -1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                if (focusedResultIndex >= 0 && focusedResultIndex < searchResults.length) {
                  onSelectCatalogProduct(index, searchResults[focusedResultIndex]);
                  setActiveItemSearchIndex(null);
                } else if (focusedResultIndex === searchResults.length || item.item_name?.trim()) {
                  onUpdateItem(index, { inventory_id: "", product_id: null });
                  setActiveItemSearchIndex(null);
                }
              } else if (e.key === "Escape") {
                setActiveItemSearchIndex(null);
              }
            }}
            error={error}
            className="w-full pr-9 text-sm"
          />
          <Search
            size={14}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-admin-text-muted pointer-events-none"
          />
        </div>

        {isSelectedFromCatalog && (
          <button
            type="button"
            title="Clear linked product"
            aria-label="Clear linked product"
            onClick={() => onSelectCatalogProduct(index, null)}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-md text-admin-text-secondary hover:text-admin-urgent-fg hover:bg-admin-bg-subtle transition-colors cursor-pointer"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {isActiveSearch && (
        <>
          <div
            className="fixed inset-0 z-10"
            onClick={() => setActiveItemSearchIndex(null)}
          />
          <div className="absolute left-0 right-0 top-full mt-1 bg-admin-bg-surface border border-admin-border rounded-lg shadow-overlay z-50 max-h-[280px] overflow-y-auto divide-y divide-admin-border">
            <div className="px-3 py-2 text-xs font-semibold text-admin-text-secondary bg-admin-bg-subtle flex justify-between">
              <span>
                Inventory Catalog {isSearching ? "(Searching...)" : `(${searchResults.length} matches)`}
              </span>
              <span>Stock · Price</span>
            </div>

            {isSearching ? (
              <div className="px-3 py-3 text-sm text-admin-text-secondary text-center">
                Searching...
              </div>
            ) : searchResults.length > 0 ? (
              searchResults.map((inv, i) => {
                const pName = getProductName(inv);
                const pSku = getProductSKU(inv);
                const stock = getProductStock(inv);
                const isFocused = i === focusedResultIndex;
                return (
                  <button
                    key={inv.id ?? i}
                    type="button"
                    className={`w-full px-3 py-2.5 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm transition-colors cursor-pointer ${
                      isFocused
                        ? "bg-admin-accent-subtle border-l-2 border-admin-accent"
                        : "hover:bg-admin-bg-subtle"
                    }`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onSelectCatalogProduct(index, inv);
                      setActiveItemSearchIndex(null);
                    }}
                    onMouseEnter={() => setFocusedResultIndex(i)}
                  >
                    <div className="font-medium text-admin-text-primary truncate flex flex-col">
                      <span>{pName}</span>
                      {pSku && (
                        <span className="text-xs text-admin-text-secondary font-normal mt-0.5 font-mono">
                          SKU: {pSku}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-medium tabular-nums ${
                          stock > 0
                            ? "bg-admin-completed-bg text-admin-completed-text"
                            : "bg-admin-urgent-bg text-admin-urgent-fg"
                        }`}
                      >
                        {stock} in stock
                      </span>
                      <span className="font-semibold text-admin-text-primary tabular-nums">
                        {formatCurrency(inv.selling_rate || 0)}
                      </span>
                    </div>
                  </button>
                );
              })
            ) : (
              <div className="px-3 py-2 text-xs text-admin-text-secondary">
                No inventory matches. You can use &quot;{item.item_name || "custom item"}&quot; as a custom line item.
              </div>
            )}

            {item.item_name?.trim() && (
              <button
                type="button"
                className={`w-full px-3 py-3 text-left hover:bg-admin-accent-subtle text-admin-accent-text text-sm font-medium border-t border-admin-border flex items-center gap-1.5 cursor-pointer ${
                  focusedResultIndex === searchResults.length ? "bg-admin-accent-subtle" : ""
                }`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onUpdateItem(index, { inventory_id: "", product_id: null });
                  setActiveItemSearchIndex(null);
                }}
                onMouseEnter={() => setFocusedResultIndex(searchResults.length)}
              >
                <PlusCircle size={16} />
                Use custom item &quot;{item.item_name}&quot;
              </button>
            )}
          </div>
        </>
      )}

      {isSelectedFromCatalog && (
        <div className="flex items-center gap-1.5 mt-1 text-[11px] text-admin-completed-text font-medium">
          <Package size={12} />
          <span>Catalog product linked ({item.tax_mode === "inclusive" ? "Tax incl." : "Tax excl."})</span>
        </div>
      )}
    </div>
  );
}

interface SaleLineEditorProps {
  items: SaleInvoiceLineForm[];
  errors: Record<string, string>;
  activeItemSearchIndex: number | null;
  searchResults: CatalogSearchEntry[];
  isSearching: boolean;
  focusedResultIndex: number;
  setActiveItemSearchIndex: (idx: number | null) => void;
  setFocusedResultIndex: React.Dispatch<React.SetStateAction<number>>;
  onUpdateItem: (index: number, updates: Partial<SaleInvoiceLineForm>) => void;
  onSelectCatalogProduct: (index: number, inv: CatalogSearchEntry | null) => void;
  onRemoveItem: (index: number) => void;
  getProductName: (inv: CatalogSearchEntry) => string;
  getProductSKU: (inv: CatalogSearchEntry) => string;
  getProductStock: (inv: CatalogSearchEntry) => number;
}

export function SaleLineEditor({
  items,
  errors,
  activeItemSearchIndex,
  searchResults,
  isSearching,
  focusedResultIndex,
  setActiveItemSearchIndex,
  setFocusedResultIndex,
  onUpdateItem,
  onSelectCatalogProduct,
  onRemoveItem,
  getProductName,
  getProductSKU,
  getProductStock,
}: SaleLineEditorProps) {
  const handleQuantityChange = (index: number, item: SaleInvoiceLineForm, raw: string) => {
    const draft = sanitizeNumericDraft(raw);
    const nextQty = draft === "" ? 0 : Math.max(0, parseNumericDraft(draft, 0));
    const rate = parseNumericDraft(item.rate_input, 0);
    const updatedItem = { ...item, quantity: nextQty, quantity_input: draft };
    const calc = computeSaleLineTotals(updatedItem);
    onUpdateItem(index, {
      quantity: nextQty,
      quantity_input: draft,
      amount_input: rate && nextQty ? String(calc.subtotal) : item.amount_input,
      line_total_input: undefined,
      is_rate_auto_derived: false,
    });
  };

  const handleQuantityBlur = (index: number, item: SaleInvoiceLineForm) => {
    const raw = item.quantity_input ?? String(item.quantity);
    const normalized = normalizeNumericBlur(raw, { min: 1, fallback: 1, keepEmptyOnBlur: true });
    onUpdateItem(index, {
      quantity: normalized.text === "" ? 0 : normalized.value,
      quantity_input: normalized.text,
    });
  };

  const handleRateChange = (index: number, item: SaleInvoiceLineForm, valStr: string) => {
    const draft = sanitizeNumericDraft(valStr);
    const rate = parseNumericDraft(draft, 0);
    const updatedItem = { ...item, rate_input: draft };
    const calc = computeSaleLineTotals(updatedItem);
    onUpdateItem(index, {
      rate_input: draft,
      amount_input: rate && item.quantity ? String(calc.subtotal) : "",
      line_total_input: undefined,
      is_rate_auto_derived: false,
    });
  };

  const handleRateBlur = (index: number, item: SaleInvoiceLineForm) => {
    const normalized = normalizeNumericBlur(item.rate_input, { min: 0, fallback: 0, keepEmptyOnBlur: true });
    if (normalized.text !== item.rate_input) {
      onUpdateItem(index, { rate_input: normalized.text });
    }
  };

  const handleTaxChange = (index: number, raw: string) => {
    const draft = sanitizeNumericDraft(raw);
    onUpdateItem(index, {
      tax_percent: resolveTaxPercent(draft, 18),
      tax_percent_input: draft,
      line_total_input: undefined,
      is_rate_auto_derived: false,
    });
  };

  const handleTaxBlur = (index: number, item: SaleInvoiceLineForm) => {
    const raw = item.tax_percent_input ?? String(item.tax_percent);
    const normalized = normalizeNumericBlur(raw, { min: 0, max: 100, fallback: 18, keepEmptyOnBlur: true });
    onUpdateItem(index, {
      tax_percent: normalized.text === "" ? 18 : normalized.value,
      tax_percent_input: normalized.text,
    });
  };

  const handleLineTotalChange = (index: number, item: SaleInvoiceLineForm, valStr: string) => {
    const parsed = parseFloat(valStr);
    if (valStr === "" || isNaN(parsed)) {
      onUpdateItem(index, { line_total_input: valStr });
      return;
    }
    const targetTotal = Math.max(0, parsed);
    const res = reverseCalcLineFromTotal(
      {
        id: String(index),
        qty: Math.max(1, parseNumericDraft(item.quantity_input ?? item.quantity, 1)),
        rate: parseNumericDraft(item.rate_input, 0),
        taxPct: resolveTaxPercent(item.tax_percent_input ?? item.tax_percent, 18),
      },
      targetTotal
    );
    onUpdateItem(index, {
      line_total_input: valStr,
      rate_input: item.tax_mode === "inclusive" ? String(roundMoney(targetTotal / Math.max(1, item.quantity || 1))) : String(res.rate),
      amount_input: String(res.subtotal),
      is_rate_auto_derived: true,
    });
  };

  const handleLineTotalBlur = (index: number, item: SaleInvoiceLineForm) => {
    if (item.line_total_input === undefined) return;
    const parsed = parseFloat(item.line_total_input);
    if (!isNaN(parsed) && parsed >= 0) {
      const res = reverseCalcLineFromTotal(
        {
          id: String(index),
          qty: Math.max(1, parseNumericDraft(item.quantity_input ?? item.quantity, 1)),
          rate: parseNumericDraft(item.rate_input, 0),
          taxPct: resolveTaxPercent(item.tax_percent_input ?? item.tax_percent, 18),
        },
        parsed
      );
      onUpdateItem(index, {
        line_total_input: res.lineTotal.toFixed(2),
        rate_input: item.tax_mode === "inclusive" ? String(roundMoney(parsed / Math.max(1, item.quantity || 1))) : String(res.rate),
        amount_input: String(res.subtotal),
        is_rate_auto_derived: true,
      });
    }
  };

  const handleSerialsChange = (index: number, ids: string[], numbers: string[], freeText?: string) => {
    onUpdateItem(index, {
      selected_serial_ids: ids,
      selected_serial_numbers: numbers,
      serial_number: numbers.length > 0 ? numbers.join(", ") : freeText || "",
    });
  };

  return (
    <>
      {/* Desktop Line Table (>= lg) */}
      <div className="hidden lg:block w-full overflow-visible min-w-0">
        <table className="w-full table-fixed text-left text-sm">
          <thead className="bg-admin-bg-subtle text-admin-text-secondary border-b border-admin-border text-xs uppercase tracking-wider font-semibold">
            <tr>
              <th className="px-3 py-2.5 lg:w-[29%] xl:w-[25%]">Item / Service</th>
              <th className="px-2 py-2.5 lg:w-[10%] xl:w-[10%]">HSN/SAC</th>
              <th className="px-2 py-2.5 hidden xl:table-cell xl:w-[16%]">Serial No.</th>
              <th className="px-2 py-2.5 lg:w-[9%] xl:w-[8%] text-center">Qty</th>
              <th className="px-2 py-2.5 lg:w-[17%] xl:w-[14%] text-right">Price (₹)</th>
              <th className="px-2 py-2.5 lg:w-[10%] xl:w-[9%] text-right">Tax (%)</th>
              <th className="px-2 py-2.5 lg:w-[19%] xl:w-[14%] text-right">Total</th>
              <th className="px-1 py-2.5 lg:w-[6%] xl:w-[4%] text-center">
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-admin-border">
            {items.map((item, index) => {
              const isSelectedFromCatalog = Boolean(item.inventory_id && item.product_id);
              const { taxAmount: lineTax, lineTotal } = computeSaleLineTotals(item);

              return (
                <tr key={index} className="bg-admin-bg-surface">
                  <td className="px-3 py-3 align-top relative">
                    <CatalogItemSearchInput
                      index={index}
                      item={item}
                      error={Boolean(errors[`item_${index}`])}
                      isSelectedFromCatalog={isSelectedFromCatalog}
                      isActiveSearch={activeItemSearchIndex === index}
                      searchResults={searchResults}
                      isSearching={isSearching}
                      focusedResultIndex={focusedResultIndex}
                      setActiveItemSearchIndex={setActiveItemSearchIndex}
                      setFocusedResultIndex={setFocusedResultIndex}
                      onUpdateItem={onUpdateItem}
                      onSelectCatalogProduct={onSelectCatalogProduct}
                      getProductName={getProductName}
                      getProductSKU={getProductSKU}
                      getProductStock={getProductStock}
                    />
                    {/* Show serial selector inline on lg..xl where column is compact */}
                    <div className="mt-2 xl:hidden">
                      <SerialSelectionDropdown
                        productId={item.product_id}
                        productName={item.item_name}
                        maxQuantity={item.quantity}
                        selectedSerialIds={item.selected_serial_ids || []}
                        selectedSerialNumbers={item.selected_serial_numbers || []}
                        legacyFreeText={item.serial_number}
                        onChange={(ids, numbers, freeText) => handleSerialsChange(index, ids, numbers, freeText)}
                      />
                    </div>
                  </td>

                  <td className="px-2 py-3 align-top">
                    <Input
                      aria-label={`Item ${index + 1} HSN Code`}
                      type="text"
                      placeholder="HSN"
                      value={item.hsn_code || ""}
                      onChange={(e) => onUpdateItem(index, { hsn_code: e.target.value })}
                      className="text-xs px-2 w-full font-mono"
                    />
                  </td>

                  <td className="px-2 py-3 align-top hidden xl:table-cell min-w-0">
                    <SerialSelectionDropdown
                      productId={item.product_id}
                      productName={item.item_name}
                      maxQuantity={item.quantity}
                      selectedSerialIds={item.selected_serial_ids || []}
                      selectedSerialNumbers={item.selected_serial_numbers || []}
                      legacyFreeText={item.serial_number}
                      onChange={(ids, numbers, freeText) => handleSerialsChange(index, ids, numbers, freeText)}
                    />
                  </td>

                  <td className="px-2 py-3 align-top">
                    <Input
                      aria-label={`Item ${index + 1} Quantity`}
                      type="text"
                      inputMode="decimal"
                      placeholder="1"
                      value={item.quantity_input ?? String(item.quantity)}
                      onChange={(e) => handleQuantityChange(index, item, e.target.value)}
                      onBlur={() => handleQuantityBlur(index, item)}
                      error={Boolean(errors[`qty_${index}`])}
                      className="text-xs text-center px-1.5 font-semibold tabular-nums"
                    />
                  </td>

                  <td className="px-2 py-3 align-top">
                    <Input
                      aria-label={`Item ${index + 1} Rate`}
                      type="text"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={item.rate_input}
                      onChange={(e) => handleRateChange(index, item, e.target.value)}
                      onBlur={() => handleRateBlur(index, item)}
                      error={Boolean(errors[`rate_${index}`])}
                      className="text-xs text-right px-2.5 font-medium tabular-nums"
                    />
                    <div className="flex justify-end mt-1 min-h-[18px]">
                      {item.is_rate_auto_derived ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-admin-accent-subtle text-admin-accent-text border border-admin-border">
                          Auto-calc
                        </span>
                      ) : (
                        <span className="text-[10px] text-admin-text-muted">Rate / unit</span>
                      )}
                    </div>
                  </td>

                  <td className="px-2 py-3 align-top">
                    <Input
                      aria-label={`Item ${index + 1} Tax %`}
                      type="text"
                      inputMode="decimal"
                      placeholder="18"
                      value={item.tax_percent_input ?? String(item.tax_percent ?? 18)}
                      onChange={(e) => handleTaxChange(index, e.target.value)}
                      onBlur={() => handleTaxBlur(index, item)}
                      className="text-xs text-right px-2 tabular-nums"
                    />
                  </td>

                  <td className="px-2 py-3 align-top text-right">
                    <Input
                      aria-label={`Item ${index + 1} Line Total`}
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={
                        item.line_total_input !== undefined
                          ? item.line_total_input
                          : lineTotal
                            ? lineTotal.toFixed(2)
                            : ""
                      }
                      onChange={(e) => handleLineTotalChange(index, item, e.target.value)}
                      onBlur={() => handleLineTotalBlur(index, item)}
                      className="text-xs text-right font-bold px-2.5 tabular-nums"
                    />
                    <div className="flex justify-end mt-1 min-h-[18px]">
                      <span className="text-[10px] text-admin-text-secondary font-medium tabular-nums">
                        Tax: {formatCurrency(lineTax)}
                      </span>
                    </div>
                  </td>

                  <td className="px-1 py-3 align-top text-center pt-3.5">
                    <button
                      type="button"
                      onClick={() => onRemoveItem(index)}
                      className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center text-admin-text-muted hover:text-admin-urgent-fg transition-colors rounded-md hover:bg-admin-urgent-bg/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent"
                      title="Remove item"
                      aria-label={`Remove item ${index + 1}`}
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Tablet & Mobile Stacked Line Item Editor (< lg) — parity with Desktop */}
      <div className="lg:hidden divide-y divide-admin-border">
        {items.map((item, index) => {
          const isSelectedFromCatalog = Boolean(item.inventory_id && item.product_id);
          const { taxAmount: lineTax, lineTotal } = computeSaleLineTotals(item);

          return (
            <div key={index} className="p-4 space-y-3 bg-admin-bg-surface min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-admin-text-secondary">
                  Line Item #{index + 1}
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveItem(index)}
                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-admin-text-muted hover:text-admin-urgent-fg transition-colors rounded-md hover:bg-admin-urgent-bg/40 cursor-pointer"
                  title="Remove item"
                  aria-label={`Remove line item ${index + 1}`}
                >
                  <Trash2 size={16} />
                </button>
              </div>

              <CatalogItemSearchInput
                index={index}
                item={item}
                error={Boolean(errors[`item_${index}`])}
                isSelectedFromCatalog={isSelectedFromCatalog}
                isActiveSearch={activeItemSearchIndex === index}
                searchResults={searchResults}
                isSearching={isSearching}
                focusedResultIndex={focusedResultIndex}
                setActiveItemSearchIndex={setActiveItemSearchIndex}
                setFocusedResultIndex={setFocusedResultIndex}
                onUpdateItem={onUpdateItem}
                onSelectCatalogProduct={onSelectCatalogProduct}
                getProductName={getProductName}
                getProductSKU={getProductSKU}
                getProductStock={getProductStock}
              />

              <SerialSelectionDropdown
                productId={item.product_id}
                productName={item.item_name}
                maxQuantity={item.quantity}
                selectedSerialIds={item.selected_serial_ids || []}
                selectedSerialNumbers={item.selected_serial_numbers || []}
                legacyFreeText={item.serial_number}
                onChange={(ids, numbers, freeText) => handleSerialsChange(index, ids, numbers, freeText)}
              />

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-admin-text-secondary mb-1">HSN/SAC</label>
                  <Input
                    type="text"
                    placeholder="HSN"
                    value={item.hsn_code || ""}
                    onChange={(e) => onUpdateItem(index, { hsn_code: e.target.value })}
                    className="text-xs w-full font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-admin-text-secondary mb-1">Qty</label>
                  <Input
                    type="text"
                    inputMode="decimal"
                    placeholder="1"
                    value={item.quantity_input ?? String(item.quantity)}
                    onChange={(e) => handleQuantityChange(index, item, e.target.value)}
                    onBlur={() => handleQuantityBlur(index, item)}
                    error={Boolean(errors[`qty_${index}`])}
                    className="text-xs w-full text-center tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-admin-text-secondary mb-1">Price (₹)</label>
                  <Input
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={item.rate_input}
                    onChange={(e) => handleRateChange(index, item, e.target.value)}
                    onBlur={() => handleRateBlur(index, item)}
                    error={Boolean(errors[`rate_${index}`])}
                    className="text-xs w-full text-right tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-admin-text-secondary mb-1">Tax (%)</label>
                  <Input
                    type="text"
                    inputMode="decimal"
                    placeholder="18"
                    value={item.tax_percent_input ?? String(item.tax_percent ?? 18)}
                    onChange={(e) => handleTaxChange(index, e.target.value)}
                    onBlur={() => handleTaxBlur(index, item)}
                    className="text-xs w-full text-right tabular-nums"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[11px] font-medium text-admin-text-secondary mb-1">Line Total (₹)</label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={
                      item.line_total_input !== undefined
                        ? item.line_total_input
                        : lineTotal
                          ? lineTotal.toFixed(2)
                          : ""
                    }
                    onChange={(e) => handleLineTotalChange(index, item, e.target.value)}
                    onBlur={() => handleLineTotalBlur(index, item)}
                    className="text-xs w-full text-right font-bold tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-admin-text-secondary tabular-nums">
                <span>Tax: {formatCurrency(lineTax)}</span>
                <span className="font-bold text-admin-text-primary">Line Total: {formatCurrency(lineTotal)}</span>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
