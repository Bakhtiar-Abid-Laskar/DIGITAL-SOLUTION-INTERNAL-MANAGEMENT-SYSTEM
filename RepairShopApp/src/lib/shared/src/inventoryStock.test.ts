import {
  inventoryViewRowToWithProduct,
  parseInventorySummary,
  EMPTY_INVENTORY_SUMMARY,
  InventoryStockViewRow,
} from './inventoryStock';

describe('inventoryStock helpers', () => {
  it('parses get_inventory_summary array or empty response safely', () => {
    expect(parseInventorySummary(null)).toEqual(EMPTY_INVENTORY_SUMMARY);
    expect(
      parseInventorySummary([
        {
          total_count: '5',
          in_stock_count: '2',
          low_stock_count: '2',
          out_of_stock_count: '1',
          attention_count: '3',
        },
      ])
    ).toEqual({
      total_count: 5,
      in_stock_count: 2,
      low_stock_count: 2,
      out_of_stock_count: 1,
      attention_count: 3,
    });
  });

  it('converts inventory_stock_view row into InventoryWithProduct for modals', () => {
    const viewRow: InventoryStockViewRow = {
      id: 'inv-1',
      product_id: 'prod-1',
      name: 'ram 16gb',
      item_name: 'ram 16gb',
      sku: null,
      hsn_sac: '8473',
      unit: 'Pcs',
      tax_mode: 'exclusive',
      cgst_rate: 9,
      sgst_rate: 9,
      igst_rate: 18,
      is_active: true,
      quantity: 3,
      quantity_cached: 3,
      stock_quantity: 3,
      purchase_rate: 5500,
      selling_rate: 8500,
      low_stock_threshold: 5,
      minimum_stock_level: 0,
      location: 'Shelf A',
      last_updated: '2026-12-01T20:47:50.000Z',
      is_out_of_stock: false,
      is_low_stock: true,
      needs_reorder: true,
      stock_status: 'low_stock',
    };

    const adapted = inventoryViewRowToWithProduct(viewRow);
    expect(adapted.id).toBe('inv-1');
    expect(adapted.quantity_cached).toBe(3);
    expect(adapted.products.name).toBe('ram 16gb');
    expect(adapted.products.hsn_sac).toBe('8473');
    expect(adapted.products.is_active).toBe(true);
  });
});
