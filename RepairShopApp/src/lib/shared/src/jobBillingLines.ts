export interface ServiceChargeLineDraft {
  id: string;
  item_name: string;
  quantity: number;
  quantity_input: string;
  unit_price: number;
  price_input: string;
  tax_percent: number;
  tax_percent_input: string;
  product_id: null;
  is_labour: true;
}

const KNOWN_SERVICE_TITLES = new Set([
  'labour charge',
  'service charge',
  'service / labour charge',
  'extra service charge',
]);

/**
 * Determines whether a persisted invoice_item represents a service/labour line.
 * Keeps serial assignment disabled on extra user-added service lines across reloads.
 */
export function isServiceChargeInvoiceItem(
  item: { product_id?: string | null; item_name?: string | null },
  jobTypeTitle?: string | null,
  materials: Array<{ material_name?: string | null }> = []
): boolean {
  if (item.product_id) {
    return false;
  }

  const normalizedName = (item.item_name || '').trim().toLowerCase();
  if (!normalizedName) {
    return true;
  }

  if (KNOWN_SERVICE_TITLES.has(normalizedName)) {
    return true;
  }

  const normalizedJobTitle = (jobTypeTitle || '').trim().toLowerCase();
  if (normalizedJobTitle && normalizedName === normalizedJobTitle) {
    return true;
  }

  const materialNames = new Set(
    materials
      .map((m) => (m.material_name || '').trim().toLowerCase())
      .filter(Boolean)
  );

  // Manual ad-hoc parts in job_materials also lack product_id, so only treat
  // unlinked invoice items as service lines when they are not in logged materials.
  return !materialNames.has(normalizedName);
}

/**
 * Creates a blank extra service-charge line item with editable quantity, rate, and description.
 */
export function createExtraServiceLine(
  idPrefix = 'extra-service',
  defaultTitle = 'Service Charge'
): ServiceChargeLineDraft {
  const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id: `${idPrefix}-${uniqueSuffix}`,
    item_name: defaultTitle,
    quantity: 1,
    quantity_input: '1',
    unit_price: 0,
    price_input: '',
    tax_percent: 18,
    tax_percent_input: '18',
    product_id: null,
    is_labour: true,
  };
}
