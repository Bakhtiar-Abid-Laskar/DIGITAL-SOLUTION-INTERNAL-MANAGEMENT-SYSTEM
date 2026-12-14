import {
  EXCLUDED_INVOICE_STATUSES,
  INVOICE_STATUSES,
  JOB_PRIORITIES,
  JOB_STATUSES,
  NON_COLLECTIBLE_INVOICE_STATUSES,
  OPEN_JOB_STATUSES,
  TERMINAL_JOB_STATUSES,
  buildInvoiceSearchOrClause,
  buildSafeOrIlikeClause,
  deriveInvoiceStatus,
  escapePostgrestLike,
  extractPhoneSearchVariants,
  getInvoiceStatusFilterValues,
  inventoryStockFilterToMobileTab,
  isInvoiceExcludedFromTotals,
  matchesPhoneSearch,
  normalizeInvoiceStatus,
  normalizeJobTabFilter,
  parseInventoryStockFilter,
  parseMaterialTabFilter,
  parseSaleTabFilter,
  quotePostgrestValue,
  sanitizeSearchTerm,
  sanitizeSpreadsheetCell,
} from './jobFilters';

describe('jobFilters shared constants & query helpers', () => {
  it('defines complete canonical job statuses & valid priorities aligned with DB constraints', () => {
    expect(JOB_STATUSES).toEqual([
      'Received',
      'In Progress',
      'Waiting for Materials',
      'Delay for Customer Response',
      'Other',
      'Completed',
      'Not Repairable',
      'Delivered',
      'Cancelled',
    ]);
    expect(OPEN_JOB_STATUSES.length + TERMINAL_JOB_STATUSES.length).toBe(JOB_STATUSES.length);
    expect(JOB_PRIORITIES).toEqual(['Normal', 'High', 'Urgent']);
  });

  it('maps invoice filter tabs cleanly and excludes "all"', () => {
    expect(getInvoiceStatusFilterValues('all')).toBeNull();
    expect(getInvoiceStatusFilterValues('paid')).toEqual(['paid', 'Paid']);
    expect(getInvoiceStatusFilterValues('partial')).toEqual(['partial', 'Partial']);
    expect(getInvoiceStatusFilterValues('amended')).toEqual(['amended', 'Amended']);
    expect(getInvoiceStatusFilterValues('unpaid', { includePartialInUnpaid: true })).toEqual([
      'unpaid',
      'Unpaid',
      'pending',
      'Pending',
      'partial',
      'Partial',
    ]);
  });

  it('normalizes job tab aliases including active/open & urgent (#16)', () => {
    expect(normalizeJobTabFilter('')).toBe('All');
    expect(normalizeJobTabFilter('active')).toBe('Active');
    expect(normalizeJobTabFilter('open')).toBe('Active');
    expect(normalizeJobTabFilter('urgent')).toBe('Urgent');
    expect(normalizeJobTabFilter('Waiting')).toBe('Waiting for Materials');
    expect(normalizeJobTabFilter('Completed Today')).toBe('Completed');
    expect(normalizeJobTabFilter('Delay for Customer Response')).toBe('Delay for Customer Response');
  });

  it('parses web & mobile route deep-link params consistently (#16)', () => {
    expect(parseInventoryStockFilter('low')).toBe('low_stock');
    expect(parseInventoryStockFilter('low_stock')).toBe('low_stock');
    expect(parseInventoryStockFilter('Low Stock')).toBe('low_stock');
    expect(parseInventoryStockFilter('out')).toBe('out_of_stock');
    expect(parseInventoryStockFilter('out_of_stock')).toBe('out_of_stock');
    expect(parseInventoryStockFilter('all')).toBe('all');
    expect(parseInventoryStockFilter('')).toBeNull();

    expect(inventoryStockFilterToMobileTab('low')).toBe('Low Stock');
    expect(inventoryStockFilterToMobileTab('out_of_stock')).toBe('Out of Stock');
    expect(inventoryStockFilterToMobileTab('All')).toBe('All');
    expect(inventoryStockFilterToMobileTab('unknown')).toBeNull();

    expect(parseMaterialTabFilter('allotted')).toBe('allotted');
    expect(parseMaterialTabFilter('Returned')).toBe('returned');
    expect(parseMaterialTabFilter('ALL')).toBe('all');
    expect(parseMaterialTabFilter('invalid')).toBeNull();

    expect(parseSaleTabFilter('unpaid')).toBe('unpaid');
    expect(parseSaleTabFilter('PARTIAL')).toBe('partial');
    expect(parseSaleTabFilter('bad')).toBeNull();
  });

  it('escapes %, _, and \\ and safely quotes commas/parens in PostgREST .or() filters', () => {
    expect(sanitizeSearchTerm('  foo  ')).toBe('foo');
    expect(escapePostgrestLike('100%_test\\a')).toBe('100\\%\\_test\\\\a');
    expect(quotePostgrestValue('"%a,b(1)%"')).toBe('"%a,b(1)%"');

    const clause = buildSafeOrIlikeClause(['customer_name', 'reported_issue'], ' 50%_off, (urgent) ');
    expect(clause).toBe(
      'customer_name.ilike."%50\\%\\_off, (urgent)%",reported_issue.ilike."%50\\%\\_off, (urgent)%"'
    );
    expect(buildSafeOrIlikeClause(['customer_name'], '   ')).toBeNull();
  });

  it('extracts Indian phone variants and matches formatted numbers consistently', () => {
    expect(extractPhoneSearchVariants('+91 98765 43210')).toEqual(['919876543210', '9876543210']);
    expect(extractPhoneSearchVariants('09876-54321')).toEqual(['0987654321', '987654321']);
    expect(extractPhoneSearchVariants('98')).toEqual([]);

    expect(matchesPhoneSearch('9876543210', '+91 98765 43210')).toBe(true);
    expect(matchesPhoneSearch('+919876543210', '98765-43210')).toBe(true);
    expect(matchesPhoneSearch('9876543210', '098765')).toBe(true);
    expect(matchesPhoneSearch('9876543210', '99999')).toBe(false);

    const orWithPhone = buildSafeOrIlikeClause(
      ['customer_name'],
      '+91 98765-43210',
      ['customer_contact']
    );
    expect(orWithPhone).toContain('customer_contact.ilike."%9876543210%"');
  });

  it('builds safe invoice search .or() clause with DS code shorthand and matched item IDs', () => {
    const clause = buildInvoiceSearchOrClause('DS/2026-27/0066', {
      textColumns: ['customer_name', 'notes'],
      phoneColumns: ['customer_contact'],
      matchedInvoiceIds: ['inv-1', 'inv-2'],
    });
    expect(clause).toContain('invoice_code.ilike."%DS/2026-27/0066%"');
    expect(clause).toContain('invoice_code.ilike."%-0066%"');
    expect(clause).toContain('id.in.(inv-1,inv-2)');
  });

  it('neutralizes leading spreadsheet formula characters cleanly', () => {
    expect(sanitizeSpreadsheetCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(sanitizeSpreadsheetCell('+123')).toBe("'+123");
    expect(sanitizeSpreadsheetCell('-100')).toBe("'-100");
    expect(sanitizeSpreadsheetCell('@cmd')).toBe("'@cmd");
    expect(sanitizeSpreadsheetCell('Shop electricity bill')).toBe('Shop electricity bill');
    expect(sanitizeSpreadsheetCell(null)).toBe('');
  });

  it('derives and excludes invoice statuses consistently (#10 / #13)', () => {
    expect(INVOICE_STATUSES).toEqual(['draft', 'unpaid', 'partial', 'paid', 'amended', 'cancelled']);
    expect(EXCLUDED_INVOICE_STATUSES).toEqual(['cancelled', 'amended']);
    expect(NON_COLLECTIBLE_INVOICE_STATUSES).toEqual(['cancelled', 'amended', 'draft']);

    expect(normalizeInvoiceStatus('pending')).toBe('unpaid');
    expect(normalizeInvoiceStatus('PAID')).toBe('paid');
    expect(normalizeInvoiceStatus('void')).toBe('cancelled');

    expect(isInvoiceExcludedFromTotals('cancelled')).toBe(true);
    expect(isInvoiceExcludedFromTotals('Amended')).toBe(true);
    expect(isInvoiceExcludedFromTotals('draft')).toBe(false);
    expect(isInvoiceExcludedFromTotals('draft', { excludeDraft: true })).toBe(true);
    expect(isInvoiceExcludedFromTotals('unpaid', { excludeDraft: true })).toBe(false);

    expect(deriveInvoiceStatus({ status: 'draft', amountPaid: 0, grandTotal: 1000 })).toBe('draft');
    expect(deriveInvoiceStatus({ status: 'draft', amountPaid: 200, grandTotal: 1000 })).toBe('partial');
    expect(deriveInvoiceStatus({ status: 'unpaid', amountPaid: 0, grandTotal: 1000 })).toBe('unpaid');
    expect(deriveInvoiceStatus({ status: 'unpaid', amountPaid: 1000, grandTotal: 1000 })).toBe('paid');
    expect(deriveInvoiceStatus({ status: 'cancelled', amountPaid: 1000, grandTotal: 1000 })).toBe('cancelled');
    expect(deriveInvoiceStatus({ status: 'amended', amountPaid: 1000, grandTotal: 1000 })).toBe('amended');
  });
});
