/**
 * Central shop / company configuration used across invoices and customer WhatsApp notifications.
 * Read from here rather than hardcoding business identity details in templates or UI components.
 */
export interface ShopConfig {
  name: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  gstNumber: string;
  workingHours: string;
  defaultReviewUrl: string;
}

export const MAIN_SITE_URL = 'https://digitalsolution.cc';
export const FEEDBACK_LINK_VALIDITY_DAYS = 30;

export const SHOP_CONFIG: ShopConfig = {
  name: 'Digital Solution',
  tagline: 'SMART SOLUTION FOR A DIGITAL FUTURE',
  address: 'Rangirkhari, Tarani Road, Silchar-788005, Cachar, Assam',
  phone: '7002204047 / 7002611748',
  email: 'digitalsolutionsilchar@gmail.com',
  gstNumber: '18FYJPS4538B1Z4',
  workingHours: 'Mon–Sat, 10:00 AM – 8:00 PM',
  defaultReviewUrl: 'https://forms.gle/DigiSolutionReview',
};
