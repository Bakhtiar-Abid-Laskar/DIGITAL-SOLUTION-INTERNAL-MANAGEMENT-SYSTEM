import {
  calculateBillingTotals,
  createExtraServiceLine,
  isServiceChargeInvoiceItem,
} from '@repairshop/shared';

describe('jobBillingLines service charge helpers (#7)', () => {
  it('creates extra service charge lines with editable quantity and no product_id', () => {
    const extra = createExtraServiceLine('extra-service', 'Additional Mounting');
    expect(extra.is_labour).toBe(true);
    expect(extra.product_id).toBeNull();
    expect(extra.quantity).toBe(1);
    expect(extra.item_name).toBe('Additional Mounting');

    const totals = calculateBillingTotals({
      items: [{ ...extra, quantity: 3, unit_price: 400, tax_percent: 18 }],
    });
    expect(totals.subtotal).toBe(1200);
    expect(totals.taxAmount).toBe(216);
    expect(totals.roundOff).toBe(0);
    expect(totals.grandTotal).toBe(1416);
  });

  it('identifies extra custom service lines on reload while keeping serializable parts as non-service', () => {
    const materials = [{ material_name: 'CPPLUS NVR 8CH' }];

    expect(
      isServiceChargeInvoiceItem(
        { product_id: null, item_name: 'Additional Cabling Labour' },
        'CCTV Installation',
        materials
      )
    ).toBe(true);

    expect(
      isServiceChargeInvoiceItem(
        { product_id: null, item_name: 'CCTV Installation' },
        'CCTV Installation',
        materials
      )
    ).toBe(true);

    expect(
      isServiceChargeInvoiceItem(
        { product_id: null, item_name: 'CPPLUS NVR 8CH' },
        'CCTV Installation',
        materials
      )
    ).toBe(false);

    expect(
      isServiceChargeInvoiceItem(
        { product_id: 'prod-123', item_name: 'Service Charge' },
        'CCTV Installation',
        materials
      )
    ).toBe(false);
  });
});
