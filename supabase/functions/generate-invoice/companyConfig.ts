// companyConfig.ts — Hardcoded company details for invoice rendering.
// Change any value here to update all generated invoices instantly.
// No DB query needed — these are stable business identity fields.

import { SHOP_CONFIG } from '../_shared/shopConfig.ts';

export const COMPANY = {
  name: SHOP_CONFIG.name,
  tagline: SHOP_CONFIG.tagline,
  address: SHOP_CONFIG.address,
  phone: SHOP_CONFIG.phone,
  email: SHOP_CONFIG.email,
  gstNumber: SHOP_CONFIG.gstNumber,
};

export const BANK = {
  name: 'Punjab National Bank',
  accountNo: '0313050408714',
  ifsc: 'PUNB0031320',
  upiId: 'digitalsolution@pnb',
};

export const TERMS =
  'Goods once sold will not be taken back. Warranty as per manufacturer policy. Service has no warranty.';
