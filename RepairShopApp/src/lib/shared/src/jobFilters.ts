import { getInvoiceSearchPatterns } from './billing';
import { InvoiceStatus, JobPriority, JobStatus } from './types';

export const INVOICE_STATUSES: readonly InvoiceStatus[] = [
  'draft',
  'unpaid',
  'partial',
  'paid',
  'amended',
  'cancelled',
] as const;

export const EXCLUDED_INVOICE_STATUSES: readonly InvoiceStatus[] = [
  'cancelled',
  'amended',
] as const;

export const NON_COLLECTIBLE_INVOICE_STATUSES: readonly InvoiceStatus[] = [
  'cancelled',
  'amended',
  'draft',
] as const;

export const POSTGREST_EXCLUDED_INVOICE_STATUS_LIST = '("cancelled","Cancelled","amended","Amended")';
export const POSTGREST_NON_COLLECTIBLE_INVOICE_STATUS_LIST = '("cancelled","Cancelled","amended","Amended","draft","Draft")';

/**
 * Normalizes raw invoice status strings (including legacy `'pending'`) into canonical `InvoiceStatus`.
 */
export function normalizeInvoiceStatus(raw: string | null | undefined): InvoiceStatus {
  const s = (raw || '').trim().toLowerCase();
  if (s === 'paid') return 'paid';
  if (s === 'partial') return 'partial';
  if (s === 'draft') return 'draft';
  if (s === 'amended') return 'amended';
  if (s === 'cancelled' || s === 'void') return 'cancelled';
  return 'unpaid';
}

/**
 * Returns true when an invoice should be excluded from active revenue, ledger, pending dues,
 * or job-to-invoice lookups.
 */
export function isInvoiceExcludedFromTotals(
  status: string | null | undefined,
  options?: { excludeDraft?: boolean }
): boolean {
  const norm = normalizeInvoiceStatus(status);
  if (norm === 'cancelled' || norm === 'amended') return true;
  if (options?.excludeDraft && norm === 'draft') return true;
  return false;
}

/**
 * Derives canonical `InvoiceStatus` from an explicit status override and payment totals.
 * Preserves terminal states (`cancelled`, `amended`) and unissued `draft` bills with zero payment.
 */
export function deriveInvoiceStatus(params: {
  status?: string | null;
  amountPaid?: number | null;
  grandTotal?: number | null;
}): InvoiceStatus {
  const rawLower = (params.status || '').trim().toLowerCase();
  if (rawLower === 'cancelled' || rawLower === 'void') return 'cancelled';
  if (rawLower === 'amended') return 'amended';

  const paid = Math.round((Number(params.amountPaid) || 0) * 100) / 100;
  const total = Math.round((Number(params.grandTotal) || 0) * 100) / 100;

  if (rawLower === 'draft' && paid <= 0) return 'draft';
  if (total <= 0) return rawLower === 'draft' ? 'draft' : 'paid';
  if (paid >= total) return 'paid';
  if (paid > 0) return 'partial';
  return 'unpaid';
}

export const JOB_STATUSES: readonly JobStatus[] = [
  'Received',
  'In Progress',
  'Waiting for Materials',
  'Delay for Customer Response',
  'Other',
  'Completed',
  'Not Repairable',
  'Delivered',
  'Cancelled',
] as const;

export const OPEN_JOB_STATUSES: readonly JobStatus[] = [
  'Received',
  'In Progress',
  'Waiting for Materials',
  'Delay for Customer Response',
  'Other',
] as const;

export const TERMINAL_JOB_STATUSES: readonly JobStatus[] = [
  'Completed',
  'Not Repairable',
  'Delivered',
  'Cancelled',
] as const;

export const JOB_PRIORITIES: readonly JobPriority[] = [
  'Normal',
  'High',
  'Urgent',
] as const;

export type InvoiceFilterKey =
  | 'all'
  | 'paid'
  | 'partial'
  | 'draft'
  | 'unpaid'
  | 'amended'
  | 'cancelled';

const INVOICE_STATUS_DB_VALUES: Record<Exclude<InvoiceFilterKey, 'all'>, readonly string[]> = {
  paid: ['paid', 'Paid'],
  partial: ['partial', 'Partial'],
  draft: ['draft', 'Draft'],
  unpaid: ['unpaid', 'Unpaid', 'pending', 'Pending'],
  amended: ['amended', 'Amended'],
  cancelled: ['cancelled', 'Cancelled'],
};

/**
 * Returns exact DB `invoices.status` values for a filter tab, or null for `'all'`.
 * When `includePartialInUnpaid` is true (mobile SalesListScreen), `'unpaid'` includes partial/pending dues.
 */
export function getInvoiceStatusFilterValues(
  filterKey: string | null | undefined,
  options?: { includePartialInUnpaid?: boolean }
): string[] | null {
  const normalized = (filterKey || '').trim().toLowerCase();
  if (!normalized || normalized === 'all') return null;
  if (normalized === 'unpaid' && options?.includePartialInUnpaid) {
    return [
      ...INVOICE_STATUS_DB_VALUES.unpaid,
      ...INVOICE_STATUS_DB_VALUES.partial,
    ];
  }
  if (normalized in INVOICE_STATUS_DB_VALUES) {
    return [...INVOICE_STATUS_DB_VALUES[normalized as Exclude<InvoiceFilterKey, 'all'>]];
  }
  return [filterKey!.trim()];
}

/**
 * Normalizes navigation/route filter aliases into canonical job filter tab values.
 */
export function normalizeJobTabFilter(raw: string | null | undefined): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return 'All';
  const lower = trimmed.toLowerCase();
  if (lower === 'active' || lower === 'open') return 'Active';
  if (lower === 'urgent') return 'Urgent';
  if (trimmed === 'Waiting') return 'Waiting for Materials';
  if (trimmed === 'Completed Today') return 'Completed';
  return trimmed;
}

export type InventoryStockFilterParam = 'all' | 'low_stock' | 'out_of_stock';
export type MobileInventoryTabParam = 'All' | 'Low Stock' | 'Out of Stock';
export type MaterialTabParam = 'allotted' | 'returned' | 'all';
export type SaleTabParam = 'all' | 'paid' | 'unpaid' | 'partial' | 'draft' | 'amended' | 'cancelled';

/**
 * Parses URL/route stock filter params (`low`, `low_stock`, `Low Stock`, `out`, `out_of_stock`, `Out of Stock`).
 * Returns null if param is omitted or unrecognized.
 */
export function parseInventoryStockFilter(raw: string | null | undefined): InventoryStockFilterParam | null {
  const normalized = (raw || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!normalized) return null;
  if (normalized === 'low' || normalized === 'low_stock') return 'low_stock';
  if (normalized === 'out' || normalized === 'out_of_stock') return 'out_of_stock';
  if (normalized === 'all') return 'all';
  return null;
}

export function inventoryStockFilterToMobileTab(raw: string | null | undefined): MobileInventoryTabParam | null {
  const parsed = parseInventoryStockFilter(raw);
  if (parsed === 'low_stock') return 'Low Stock';
  if (parsed === 'out_of_stock') return 'Out of Stock';
  if (parsed === 'all') return 'All';
  return null;
}

export function parseMaterialTabFilter(raw: string | null | undefined): MaterialTabParam | null {
  const normalized = (raw || '').trim().toLowerCase();
  if (normalized === 'allotted' || normalized === 'returned' || normalized === 'all') {
    return normalized;
  }
  return null;
}

export function parseSaleTabFilter(raw: string | null | undefined): SaleTabParam | null {
  const normalized = (raw || '').trim().toLowerCase();
  if (
    normalized === 'all' ||
    normalized === 'paid' ||
    normalized === 'unpaid' ||
    normalized === 'partial' ||
    normalized === 'draft' ||
    normalized === 'amended' ||
    normalized === 'cancelled'
  ) {
    return normalized;
  }
  return null;
}

/**
 * Trims a user search query and collapses empty whitespace to empty string.
 */
export function sanitizeSearchTerm(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '';
  return raw.trim();
}

/**
 * Escapes PostgreSQL LIKE/ILIKE special characters (`\`, `%`, `_`).
 */
export function escapePostgrestLike(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

/**
 * Quotes a PostgREST `.or()` filter operand so commas, parentheses, and spaces
 * inside user input cannot break PostgREST logic tree parsing (PGRST100).
 */
export function quotePostgrestValue(value: string): string {
  const safe = value.replace(/"/g, '');
  return `"${safe}"`;
}

/**
 * Extracts normalized phone digit substrings (>= 4 digits) so queries formatted as
 * `+91 98765 43210`, `098765-43210`, etc. match stored 10-digit contacts.
 */
export function extractPhoneSearchVariants(raw: string | null | undefined): string[] {
  const trimmed = sanitizeSearchTerm(raw);
  if (!trimmed) return [];
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 4 || digits.length > 15) return [];

  const variants = new Set<string>([digits]);
  if (digits.startsWith('91') && digits.length >= 6) {
    variants.add(digits.slice(2));
  }
  const withoutLeadingZeros = digits.replace(/^0+/, '');
  if (withoutLeadingZeros.length >= 4) {
    variants.add(withoutLeadingZeros);
  }
  return Array.from(variants);
}

/**
 * Checks whether a stored phone string matches a formatted or raw user query.
 */
export function matchesPhoneSearch(
  storedPhone: string | null | undefined,
  rawQuery: string | null | undefined
): boolean {
  const q = sanitizeSearchTerm(rawQuery).toLowerCase();
  if (!q) return true;
  const rawStored = (storedPhone || '').toLowerCase();
  if (rawStored.includes(q)) return true;

  const storedDigits = rawStored.replace(/\D/g, '');
  if (!storedDigits) return false;
  const variants = extractPhoneSearchVariants(q);
  return variants.some((v) => storedDigits.includes(v));
}

/**
 * Builds a PostgREST `.or(...)` ILIKE clause across text columns and optional phone columns,
 * safely escaping LIKE wildcards and quoting filter values. Returns `null` for empty queries.
 */
export function buildSafeOrIlikeClause(
  textColumns: readonly string[],
  rawQuery: string | null | undefined,
  phoneColumns: readonly string[] = []
): string | null {
  const trimmed = sanitizeSearchTerm(rawQuery);
  if (!trimmed) return null;

  const escaped = escapePostgrestLike(trimmed);
  const pattern = quotePostgrestValue(`%${escaped}%`);
  const clauses: string[] = [];

  for (const col of textColumns) {
    clauses.push(`${col}.ilike.${pattern}`);
  }

  if (phoneColumns.length > 0) {
    const phoneVariants = extractPhoneSearchVariants(trimmed);
    for (const col of phoneColumns) {
      if (!textColumns.includes(col)) {
        clauses.push(`${col}.ilike.${pattern}`);
      }
      for (const variant of phoneVariants) {
        const phonePattern = quotePostgrestValue(`%${variant}%`);
        if (phonePattern !== pattern) {
          clauses.push(`${col}.ilike.${phonePattern}`);
        }
      }
    }
  }

  return clauses.length > 0 ? clauses.join(',') : null;
}

/**
 * Builds a safe `.or(...)` clause for `invoices` search combining invoice code patterns,
 * text columns, phone digit variants, and matched `invoice_items` invoice IDs.
 */
export function buildInvoiceSearchOrClause(
  rawQuery: string | null | undefined,
  options?: {
    textColumns?: readonly string[];
    phoneColumns?: readonly string[];
    matchedInvoiceIds?: readonly string[];
  }
): string | null {
  const trimmed = sanitizeSearchTerm(rawQuery);
  if (!trimmed) return null;

  const textColumns = options?.textColumns ?? ['customer_name'];
  const phoneColumns = options?.phoneColumns ?? ['customer_contact'];
  const matchedIds = (options?.matchedInvoiceIds ?? []).filter(Boolean);

  const codeClauses = getInvoiceSearchPatterns(trimmed).map((pat) => {
    const inner = pat.slice(1, -1);
    return `invoice_code.ilike.${quotePostgrestValue(`%${escapePostgrestLike(inner)}%`)}`;
  });

  const baseClause = buildSafeOrIlikeClause(textColumns, trimmed, phoneColumns);
  const parts = [...codeClauses];
  if (baseClause) parts.push(baseClause);
  if (matchedIds.length > 0) {
    parts.push(`id.in.(${matchedIds.join(',')})`);
  }

  return parts.length > 0 ? parts.join(',') : null;
}

/**
 * Prevents spreadsheet formula injection when exporting user-entered text to CSV/XLSX.
 * Cells starting with `=`, `+`, `-`, `@`, tab, or carriage return are prefixed with `'`.
 */
export function sanitizeSpreadsheetCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}
