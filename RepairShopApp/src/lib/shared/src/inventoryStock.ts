import { InventoryWithProduct, TaxMode } from './types';

export type InventoryStockStatus = 'out_of_stock' | 'low_stock' | 'in_stock';

/** Mirrors public.inventory_stock_view (single source of truth for active stock). */
export interface InventoryStockViewRow {
  id: string;
  product_id: string;
  name: string;
  item_name: string;
  sku?: string | null;
  hsn_sac?: string | null;
  unit: string;
  tax_mode: TaxMode;
  cgst_rate: number;
  sgst_rate: number;
  igst_rate: number;
  is_active: boolean;
  quantity: number;
  quantity_cached: number;
  stock_quantity: number;
  purchase_rate: number;
  selling_rate: number;
  low_stock_threshold: number;
  minimum_stock_level: number;
  location?: string | null;
  last_updated: string;
  is_out_of_stock: boolean;
  is_low_stock: boolean;
  needs_reorder: boolean;
  stock_status: InventoryStockStatus;
}

/** Mirrors public.get_inventory_summary(p_search) RPC row. */
export interface InventorySummaryCounts {
  total_count: number;
  in_stock_count: number;
  low_stock_count: number;
  out_of_stock_count: number;
  attention_count: number;
}

export const EMPTY_INVENTORY_SUMMARY: InventorySummaryCounts = {
  total_count: 0,
  in_stock_count: 0,
  low_stock_count: 0,
  out_of_stock_count: 0,
  attention_count: 0,
};

/** Adapts a canonical view row to the nested InventoryWithProduct shape expected by edit modals. */
export function inventoryViewRowToWithProduct(row: InventoryStockViewRow): InventoryWithProduct {
  const qty = Number(row.quantity ?? row.quantity_cached ?? 0);
  const nowIso = row.last_updated || new Date().toISOString();
  return {
    id: row.id,
    product_id: row.product_id,
    quantity_cached: qty,
    purchase_rate: Number(row.purchase_rate || 0),
    selling_rate: Number(row.selling_rate || 0),
    low_stock_threshold: Number(row.low_stock_threshold ?? 5),
    minimum_stock_level: Number(row.minimum_stock_level ?? 0),
    location: row.location ?? null,
    last_updated: row.last_updated,
    products: {
      id: row.product_id,
      name: row.name,
      sku: row.sku ?? null,
      hsn_sac: row.hsn_sac ?? null,
      unit: row.unit || 'Pcs',
      cgst_rate: Number(row.cgst_rate ?? 9),
      sgst_rate: Number(row.sgst_rate ?? 9),
      igst_rate: Number(row.igst_rate ?? 18),
      tax_mode: row.tax_mode || 'exclusive',
      is_active: row.is_active ?? true,
      created_at: nowIso,
      updated_at: nowIso,
    },
  };
}

/** Normalizes Supabase RPC output for get_inventory_summary into numbers. */
export function parseInventorySummary(data: unknown): InventorySummaryCounts {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== 'object') return { ...EMPTY_INVENTORY_SUMMARY };
  const rec = row as Record<string, unknown>;
  return {
    total_count: Number(rec.total_count ?? 0),
    in_stock_count: Number(rec.in_stock_count ?? 0),
    low_stock_count: Number(rec.low_stock_count ?? 0),
    out_of_stock_count: Number(rec.out_of_stock_count ?? 0),
    attention_count: Number(rec.attention_count ?? 0),
  };
}
