import { SHOP_CONFIG, type ShopConfig } from './shopConfig.ts';
export { SHOP_CONFIG, type ShopConfig };

// ─── Event Types ──────────────────────────────────────────────────────────────

export const WhatsAppEventType = {
  JOB_CREATED: 'JOB_CREATED',
  ESTIMATE_READY: 'ESTIMATE_READY',
  JOB_APPROVED: 'JOB_APPROVED',
  JOB_IN_PROGRESS: 'JOB_IN_PROGRESS',
  JOB_WAITING_MATERIALS: 'JOB_WAITING_MATERIALS',
  READY_FOR_PICKUP: 'READY_FOR_PICKUP',
  DEVICE_DELIVERED: 'DEVICE_DELIVERED',
  REVIEW_REQUEST: 'REVIEW_REQUEST',
  INVOICE_READY: 'INVOICE_READY',
  SALE_CREATED: 'SALE_CREATED',
  PAYMENT_PENDING: 'PAYMENT_PENDING',
  PAYMENT_RECEIVED: 'PAYMENT_RECEIVED',
  ONSITE_COMPLETION_PIN: 'ONSITE_COMPLETION_PIN',
  FEEDBACK_COMPLETED: 'FEEDBACK_COMPLETED',
  FEEDBACK_NOT_REPAIRABLE: 'FEEDBACK_NOT_REPAIRABLE',
} as const;

export type WhatsAppEventType = (typeof WhatsAppEventType)[keyof typeof WhatsAppEventType];

// ─── Typed Event Payloads ─────────────────────────────────────────────────────

export interface WhatsAppBasePayload {
  customerName?: string | null;
  shop?: Partial<ShopConfig>;
}

export interface JobCreatedPayload extends WhatsAppBasePayload {
  jobCode?: string | null;
  device?: string | null;
  issue?: string | null;
  itemsReceived?: string | null;
  customerAddress?: string | null;
  advanceAmount?: number | string | null;
  trackingUrl?: string | null;
}

export interface EstimateReadyPayload extends WhatsAppBasePayload {
  jobCode?: string | null;
  device?: string | null;
  estimateAmount?: number | string | null;
  notes?: string | null;
  trackingUrl?: string | null;
}

export interface JobApprovedPayload extends WhatsAppBasePayload {
  jobCode?: string | null;
  device?: string | null;
  approvedAmount?: number | string | null;
}

export interface JobStatusUpdatePayload extends WhatsAppBasePayload {
  jobCode?: string | null;
  device?: string | null;
  trackingUrl?: string | null;
}

export interface ReadyForPickupPayload extends WhatsAppBasePayload {
  jobCode?: string | null;
  device?: string | null;
  grandTotal?: number | string | null;
  balanceDue?: number | string | null;
  trackingUrl?: string | null;
}

export interface DeviceDeliveredPayload extends WhatsAppBasePayload {
  jobCode?: string | null;
  device?: string | null;
  deliveredAt?: Date | string | null;
}

export interface ReviewRequestPayload extends WhatsAppBasePayload {
  jobCode?: string | null;
  reviewUrl?: string | null;
}

export interface InvoiceReadyPayload extends WhatsAppBasePayload {
  invoiceCode?: string | null;
  jobCode?: string | null;
  invoiceDate?: Date | string | null;
  subtotal?: number | string | null;
  taxAmount?: number | string | null;
  roundOff?: number | string | null;
  grandTotal?: number | string | null;
  amountPaid?: number | string | null;
  balanceDue?: number | string | null;
  trackingUrl?: string | null;
}

export interface SaleCreatedPayload extends WhatsAppBasePayload {
  saleCode?: string | null;
  grandTotal?: number | string | null;
  paymentMode?: string | null;
  reviewUrl?: string | null;
}

export interface PaymentPendingPayload extends WhatsAppBasePayload {
  reference?: string | null;
  totalAmount?: number | string | null;
  balanceDue?: number | string | null;
  dueDate?: Date | string | null;
}

export interface PaymentReceivedPayload extends WhatsAppBasePayload {
  reference?: string | null;
  amountPaid?: number | string | null;
  paymentMethod?: string | null;
  balanceDue?: number | string | null;
  paymentDate?: Date | string | null;
}

export interface OnsiteCompletionPinPayload extends WhatsAppBasePayload {
  jobCode?: string | null;
  device?: string | null;
  pin: string;
  expiresInMinutes?: number | null;
}

export interface FeedbackRequestPayload extends WhatsAppBasePayload {
  jobCode?: string | null;
  feedbackLink: string;
  googleReviewLink?: string | null;
  isReminder?: boolean;
}

export interface WhatsAppEventDataMap {
  [WhatsAppEventType.JOB_CREATED]: JobCreatedPayload;
  [WhatsAppEventType.ESTIMATE_READY]: EstimateReadyPayload;
  [WhatsAppEventType.JOB_APPROVED]: JobApprovedPayload;
  [WhatsAppEventType.JOB_IN_PROGRESS]: JobStatusUpdatePayload;
  [WhatsAppEventType.JOB_WAITING_MATERIALS]: JobStatusUpdatePayload;
  [WhatsAppEventType.READY_FOR_PICKUP]: ReadyForPickupPayload;
  [WhatsAppEventType.DEVICE_DELIVERED]: DeviceDeliveredPayload;
  [WhatsAppEventType.REVIEW_REQUEST]: ReviewRequestPayload;
  [WhatsAppEventType.INVOICE_READY]: InvoiceReadyPayload;
  [WhatsAppEventType.SALE_CREATED]: SaleCreatedPayload;
  [WhatsAppEventType.PAYMENT_PENDING]: PaymentPendingPayload;
  [WhatsAppEventType.PAYMENT_RECEIVED]: PaymentReceivedPayload;
  [WhatsAppEventType.ONSITE_COMPLETION_PIN]: OnsiteCompletionPinPayload;
  [WhatsAppEventType.FEEDBACK_COMPLETED]: FeedbackRequestPayload;
  [WhatsAppEventType.FEEDBACK_NOT_REPAIRABLE]: FeedbackRequestPayload;
}

// ─── Shared Pure Formatters ───────────────────────────────────────────────────

const RUPEE = '\u20B9';
const IST_TIMEZONE = 'Asia/Kolkata';

/**
 * Strips control chars, newlines, link-like content, and enforces max length
 * on untrusted customer/job text variables inserted into WhatsApp templates.
 */
export function sanitizeWhatsAppVariable(value: unknown, maxLength = 120): string | null {
  if (value === null || value === undefined) return null;
  let str = String(value)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/ftp:\/\/\S+/gi, '')
    .replace(/www\.\S+/gi, '')
    .replace(/wa\.me\/\S+/gi, '')
    .replace(/\b[a-z0-9-]+\.(?:com|in|net|org|co|cc|io|me|link|xyz|info|biz)(?:\/\S*)?/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!str) return null;
  const lower = str.toLowerCase();
  if (lower === 'null' || lower === 'undefined' || str === '—' || str === '-') return null;
  if (str.length > maxLength) {
    str = str.slice(0, maxLength).trim();
  }
  return str || null;
}

/**
 * Safely trims user/DB text and eliminates literal "null"/"undefined"/link-injection noise.
 */
export function cleanWhatsAppText(value: unknown, maxLength = 120): string | null {
  return sanitizeWhatsAppVariable(value, maxLength);
}

/**
 * Validates and cleans server-supplied HTTPS/HTTP links for WhatsApp templates.
 */
export function cleanWhatsAppUrl(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const str = String(value).replace(/[\u0000-\u001F\u007F\s]/g, '').trim();
  if (!/^https?:\/\/\S+$/i.test(str)) return null;
  return str;
}

/**
 * Title-cases a customer name cleanly while falling back safely to "Customer".
 */
export function formatCustomerName(name?: string | null): string {
  const cleaned = cleanWhatsAppText(name);
  if (!cleaned) return 'Customer';
  return cleaned
    .split(' ')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function toFiniteNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'string' ? Number(value) : value;
  return Number.isFinite(num) ? num : null;
}

/**
 * Formats an INR currency amount uniformly (e.g. ₹1,250.00 or -₹50.00).
 */
export function formatWhatsAppCurrency(amount: number | string | null | undefined): string {
  const num = toFiniteNumber(amount);
  if (num === null) return `${RUPEE}0.00`;
  const abs = Math.abs(num);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return num < 0 ? `-${RUPEE}${formatted}` : `${RUPEE}${formatted}`;
}

/**
 * Formats a signed currency delta (e.g. +₹3.30 / -₹1.00). Returns null if zero or missing.
 */
export function formatSignedWhatsAppCurrency(amount: number | string | null | undefined): string | null {
  const num = toFiniteNumber(amount);
  if (num === null || Math.abs(num) < 0.005) return null;
  const sign = num > 0 ? '+' : '-';
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(num));
  return `${sign}${RUPEE}${formatted}`;
}

/**
 * Formats a date into a single fixed format in Asia/Kolkata (e.g. "29 Nov 2026").
 * Returns null if the input cannot be parsed cleanly.
 */
export function formatWhatsAppDate(dateInput?: Date | string | null): string | null {
  if (!dateInput) return null;
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (!(d instanceof Date) || isNaN(d.getTime())) return null;
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: IST_TIMEZONE,
    }).format(d);
  } catch {
    return null;
  }
}

/**
 * Formats a date+time into a fixed format in Asia/Kolkata (e.g. "29 Nov 2026, 04:30 PM").
 */
export function formatWhatsAppDateTime(dateInput?: Date | string | null): string | null {
  if (!dateInput) return null;
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (!(d instanceof Date) || isNaN(d.getTime())) return null;
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: IST_TIMEZONE,
    }).format(d);
  } catch {
    return null;
  }
}

/**
 * Normalizes Indian and international phone numbers to E.164 digits without "+" (e.g. "919876543210").
 * Returns null when the phone number is empty or invalid.
 */
export function normalizePhoneForWhatsApp(input?: string | null): string | null {
  if (!input || typeof input !== 'string') return null;
  let digits = input.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('00')) digits = digits.slice(2);

  // 10-digit Indian mobile (6–9 prefix)
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `91${digits}`;
  }

  // 11-digit starting with 0 (09876543210)
  if (digits.length === 11 && digits.startsWith('0') && /^[6-9]/.test(digits.slice(1))) {
    return `91${digits.slice(1)}`;
  }

  // 12-digit starting with 91 (919876543210)
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) {
    return digits;
  }

  // Generic international fallback (11–15 digits, not leading 0)
  if (digits.length >= 11 && digits.length <= 15 && !digits.startsWith('0')) {
    return digits;
  }

  return null;
}

/**
 * Builds an identical, properly encoded WhatsApp link across web and mobile clients.
 * Defaults to universal https://wa.me/{digits}?text=...; pass scheme: 'native' for whatsapp://send.
 */
export function buildWhatsAppLink(
  phone: string | null | undefined,
  message: string,
  options?: { scheme?: 'web' | 'native' }
): string | null {
  const digits = normalizePhoneForWhatsApp(phone);
  if (!digits) return null;
  const encoded = encodeURIComponent(message || '');
  if (options?.scheme === 'native') {
    return `whatsapp://send?phone=${digits}&text=${encoded}`;
  }
  return `https://wa.me/${digits}?text=${encoded}`;
}

// ─── Internal Section Builders ────────────────────────────────────────────────

function resolveShop(override?: Partial<ShopConfig>): ShopConfig {
  if (!override) return SHOP_CONFIG;
  return {
    name: cleanWhatsAppText(override.name) || SHOP_CONFIG.name,
    tagline: cleanWhatsAppText(override.tagline) || SHOP_CONFIG.tagline,
    address: cleanWhatsAppText(override.address) || SHOP_CONFIG.address,
    phone: cleanWhatsAppText(override.phone) || SHOP_CONFIG.phone,
    email: cleanWhatsAppText(override.email) || SHOP_CONFIG.email,
    gstNumber: cleanWhatsAppText(override.gstNumber) || SHOP_CONFIG.gstNumber,
    workingHours: cleanWhatsAppText(override.workingHours) || SHOP_CONFIG.workingHours,
    defaultReviewUrl: cleanWhatsAppUrl(override.defaultReviewUrl) || SHOP_CONFIG.defaultReviewUrl,
  };
}

function signOff(shop: ShopConfig, includeSupportPhone = true): string[] {
  const lines: string[] = [];
  if (includeSupportPhone && shop.phone) {
    lines.push(`For queries, call ${shop.phone}.`);
  }
  lines.push(`Thank you, ${shop.name}`);
  return lines;
}

function formatCodeSuffix(device?: string | null): string {
  const cleanDevice = cleanWhatsAppText(device);
  return cleanDevice ? ` (${cleanDevice})` : '';
}

// ─── Single Source of Truth Template Builder ──────────────────────────────────

/**
 * Builds the canonical customer WhatsApp message for the given event and payload.
 * Pure, deterministic, zero UI/network side effects — produces identical text
 * whether invoked by the Receptionist app, Admin app, Admin web, or Backend Edge Functions.
 */
export function buildWhatsAppMessage<E extends WhatsAppEventType>(
  eventType: E,
  data: WhatsAppEventDataMap[E]
): string {
  const shop = resolveShop(data.shop);
  const greeting = `Hello ${formatCustomerName(data.customerName)},`;

  switch (eventType) {
    case WhatsAppEventType.JOB_CREATED: {
      const d = data as JobCreatedPayload;
      const jobCode = cleanWhatsAppText(d.jobCode) || 'Service Job';
      const device = cleanWhatsAppText(d.device) || 'Device';
      const issue = cleanWhatsAppText(d.issue) || 'Repair & Diagnostics';
      const itemsReceived = cleanWhatsAppText(d.itemsReceived);
      const address = cleanWhatsAppText(d.customerAddress);
      const advance = toFiniteNumber(d.advanceAmount);
      const trackingUrl = cleanWhatsAppUrl(d.trackingUrl);

      const details: string[] = [
        `📋 *Job Code:* ${jobCode}`,
        `📱 *Device:* ${device}`,
        `⚠️ *Reported Issue:* ${issue}`,
      ];
      if (itemsReceived) details.push(`📦 *Items Received:* ${itemsReceived}`);
      if (address) details.push(`📍 *Address:* ${address}`);
      if (advance !== null && advance > 0) details.push(`💰 *Advance Paid:* ${formatWhatsAppCurrency(advance)}`);
      if (trackingUrl) details.push(`🔗 *Track Status:* ${trackingUrl}`);

      return [
        greeting,
        '',
        `Your repair job has been registered with *${shop.name}*.`,
        '',
        ...details,
        '',
        'Our technician will inspect your device shortly, and we will update you as work progresses.',
        '',
        ...signOff(shop),
      ].join('\n');
    }

    case WhatsAppEventType.ESTIMATE_READY: {
      const d = data as EstimateReadyPayload;
      const jobCode = cleanWhatsAppText(d.jobCode) || 'Service Job';
      const deviceSuffix = formatCodeSuffix(d.device);
      const amount = toFiniteNumber(d.estimateAmount);
      const notes = cleanWhatsAppText(d.notes);
      const trackingUrl = cleanWhatsAppUrl(d.trackingUrl);

      const details: string[] = [`📋 *Job Code:* ${jobCode}${deviceSuffix}`];
      if (amount !== null && amount >= 0) details.push(`💰 *Estimated Cost:* ${formatWhatsAppCurrency(amount)}`);
      if (notes) details.push(`📝 *Details:* ${notes}`);
      if (trackingUrl) details.push(`🔗 *Approve / View:* ${trackingUrl}`);

      return [
        greeting,
        '',
        `Your repair estimate for job *${jobCode}*${deviceSuffix} at *${shop.name}* is ready.`,
        '',
        ...details,
        '',
        'Please reply to confirm so our technician can proceed with the repair.',
        '',
        ...signOff(shop),
      ].join('\n');
    }

    case WhatsAppEventType.JOB_APPROVED: {
      const d = data as JobApprovedPayload;
      const jobCode = cleanWhatsAppText(d.jobCode) || 'Service Job';
      const deviceSuffix = formatCodeSuffix(d.device);
      const amount = toFiniteNumber(d.approvedAmount);

      const lines = [
        greeting,
        '',
        `Thank you for approving the repair estimate for job *${jobCode}*${deviceSuffix}.`,
      ];
      if (amount !== null && amount > 0) {
        lines.push('', `💰 *Approved Amount:* ${formatWhatsAppCurrency(amount)}`);
      }
      lines.push(
        '',
        'Our technician is proceeding with the repair and will update you once complete.',
        '',
        ...signOff(shop)
      );
      return lines.join('\n');
    }

    case WhatsAppEventType.JOB_IN_PROGRESS: {
      const d = data as JobStatusUpdatePayload;
      const jobCode = cleanWhatsAppText(d.jobCode) || 'Service Job';
      const deviceSuffix = formatCodeSuffix(d.device);
      const trackingUrl = cleanWhatsAppUrl(d.trackingUrl);

      const lines = [
        greeting,
        '',
        `Your repair job *${jobCode}*${deviceSuffix} is now *In Progress*.`,
        'Our technician has started working on your device, and we will notify you once testing and repairs are complete.',
      ];
      if (trackingUrl) lines.push('', `🔗 *Track Status:* ${trackingUrl}`);
      lines.push('', ...signOff(shop));
      return lines.join('\n');
    }

    case WhatsAppEventType.JOB_WAITING_MATERIALS: {
      const d = data as JobStatusUpdatePayload;
      const jobCode = cleanWhatsAppText(d.jobCode) || 'Service Job';
      const deviceSuffix = formatCodeSuffix(d.device);
      const trackingUrl = cleanWhatsAppUrl(d.trackingUrl);

      const lines = [
        greeting,
        '',
        `Update for your repair job *${jobCode}*${deviceSuffix}:`,
        'Our technician has inspected your device and ordered the required replacement parts. Repair work will resume as soon as they arrive.',
      ];
      if (trackingUrl) lines.push('', `🔗 *Track Status:* ${trackingUrl}`);
      lines.push('', ...signOff(shop));
      return lines.join('\n');
    }

    case WhatsAppEventType.READY_FOR_PICKUP: {
      const d = data as ReadyForPickupPayload;
      const jobCode = cleanWhatsAppText(d.jobCode) || 'Service Job';
      const deviceSuffix = formatCodeSuffix(d.device);
      const grandTotal = toFiniteNumber(d.grandTotal);
      const balanceDue = toFiniteNumber(d.balanceDue);
      const trackingUrl = cleanWhatsAppUrl(d.trackingUrl);

      const billLines: string[] = [];
      if (grandTotal !== null && grandTotal > 0) {
        billLines.push(`💰 *Total Bill:* ${formatWhatsAppCurrency(grandTotal)}`);
      }
      if (balanceDue !== null && balanceDue > 0) {
        billLines.push(`⚠️ *Balance Due:* ${formatWhatsAppCurrency(balanceDue)}`);
      }
      if (trackingUrl) {
        billLines.push(`🔗 *Feedback / Status:* ${trackingUrl}`);
      }

      const lines = [
        greeting,
        '',
        `Great news! Your device for job *${jobCode}*${deviceSuffix} is repaired and *READY FOR PICKUP*.`,
      ];
      if (billLines.length > 0) {
        lines.push('', ...billLines);
      }
      const hoursNote = shop.workingHours ? ` during shop hours (${shop.workingHours})` : ' during shop hours';
      const addressNote = shop.address ? ` (${shop.address})` : '';
      lines.push(
        '',
        `Please visit *${shop.name}*${addressNote} with your intake receipt${hoursNote} to collect your device.`,
        '',
        ...signOff(shop)
      );
      return lines.join('\n');
    }

    case WhatsAppEventType.DEVICE_DELIVERED: {
      const d = data as DeviceDeliveredPayload;
      const jobCode = cleanWhatsAppText(d.jobCode) || 'Service Job';
      const deviceSuffix = formatCodeSuffix(d.device);
      const deliveredDate = formatWhatsAppDate(d.deliveredAt);

      const lines = [
        greeting,
        '',
        `Your device for job *${jobCode}*${deviceSuffix} has been marked *Delivered* from *${shop.name}*.`,
      ];
      if (deliveredDate) {
        lines.push('', `📅 *Delivered On:* ${deliveredDate}`);
      }
      lines.push('', ...signOff(shop));
      return lines.join('\n');
    }

    case WhatsAppEventType.REVIEW_REQUEST: {
      const d = data as ReviewRequestPayload;
      const jobCode = cleanWhatsAppText(d.jobCode);
      const reviewUrl = cleanWhatsAppUrl(d.reviewUrl) || shop.defaultReviewUrl;
      const jobPhrase = jobCode ? ` for job *${jobCode}*` : '';

      return [
        greeting,
        '',
        `Thank you for collecting your device${jobPhrase} from *${shop.name}*.`,
        '',
        'We hope you had a great experience! Please take 30 seconds to share your feedback:',
        `⭐ *Review Link:* ${reviewUrl}`,
        '',
        ...signOff(shop, false),
      ].join('\n');
    }

    case WhatsAppEventType.INVOICE_READY: {
      const d = data as InvoiceReadyPayload;
      const invoiceCode = cleanWhatsAppText(d.invoiceCode) || 'Invoice';
      const jobCode = cleanWhatsAppText(d.jobCode);
      const invoiceDate = formatWhatsAppDate(d.invoiceDate);
      const subtotal = toFiniteNumber(d.subtotal);
      const taxAmount = toFiniteNumber(d.taxAmount);
      const roundOffTxt = formatSignedWhatsAppCurrency(d.roundOff);
      const grandTotal = toFiniteNumber(d.grandTotal);
      const amountPaid = toFiniteNumber(d.amountPaid);
      const balanceDue = toFiniteNumber(d.balanceDue);
      const trackingUrl = cleanWhatsAppUrl(d.trackingUrl);

      const details: string[] = [`🧾 *Invoice No:* ${invoiceCode}`];
      if (jobCode && jobCode !== invoiceCode) details.push(`📋 *Job Code:* ${jobCode}`);
      if (invoiceDate) details.push(`📅 *Date:* ${invoiceDate}`);
      if (subtotal !== null) details.push(`💵 *Subtotal:* ${formatWhatsAppCurrency(subtotal)}`);
      if (taxAmount !== null) details.push(`🏛️ *Tax / GST:* ${formatWhatsAppCurrency(taxAmount)}`);
      if (roundOffTxt) details.push(`⚖️ *Round Off:* ${roundOffTxt}`);
      if (grandTotal !== null) details.push(`💰 *Grand Total:* ${formatWhatsAppCurrency(grandTotal)}`);
      if (amountPaid !== null) details.push(`✅ *Amount Paid:* ${formatWhatsAppCurrency(amountPaid)}`);
      if (balanceDue !== null) details.push(`⚠️ *Balance Due:* ${formatWhatsAppCurrency(Math.max(0, balanceDue))}`);
      if (trackingUrl) details.push(`🔗 *View Invoice:* ${trackingUrl}`);

      return [
        greeting,
        '',
        `Your Tax Invoice from *${shop.name}* is ready.`,
        '',
        ...details,
        '',
        ...signOff(shop),
      ].join('\n');
    }

    case WhatsAppEventType.SALE_CREATED: {
      const d = data as SaleCreatedPayload;
      const saleCode = cleanWhatsAppText(d.saleCode) || 'Counter Sale';
      const grandTotal = toFiniteNumber(d.grandTotal);
      const paymentMode = cleanWhatsAppText(d.paymentMode);
      const reviewUrl = cleanWhatsAppUrl(d.reviewUrl) || shop.defaultReviewUrl;

      const details: string[] = [`🧾 *Sale Invoice:* ${saleCode}`];
      if (grandTotal !== null) details.push(`💰 *Grand Total:* ${formatWhatsAppCurrency(grandTotal)}`);
      if (paymentMode) details.push(`💳 *Payment Mode:* ${paymentMode}`);

      return [
        greeting,
        '',
        `Thank you for your purchase at *${shop.name}*!`,
        '',
        ...details,
        '',
        'We appreciate your business! Please share your experience:',
        `⭐ *Review Link:* ${reviewUrl}`,
        '',
        ...signOff(shop),
      ].join('\n');
    }

    case WhatsAppEventType.PAYMENT_PENDING: {
      const d = data as PaymentPendingPayload;
      const reference = cleanWhatsAppText(d.reference) || 'Repair Service';
      const totalAmount = toFiniteNumber(d.totalAmount);
      const balanceDue = Math.max(0, toFiniteNumber(d.balanceDue) ?? 0);
      const dueDate = formatWhatsAppDate(d.dueDate);

      const details: string[] = [`📋 *Reference:* ${reference}`];
      if (totalAmount !== null && totalAmount > 0) {
        details.push(`💰 *Total Bill:* ${formatWhatsAppCurrency(totalAmount)}`);
      }
      details.push(`⚠️ *Balance Due:* *${formatWhatsAppCurrency(balanceDue)}*`);
      if (dueDate) details.push(`📅 *Due Date:* ${dueDate}`);

      return [
        greeting,
        '',
        `This is a friendly payment reminder from *${shop.name}*.`,
        '',
        ...details,
        '',
        'Please arrange payment at your earliest convenience via Cash, Card, or UPI.',
        '',
        ...signOff(shop),
      ].join('\n');
    }

    case WhatsAppEventType.PAYMENT_RECEIVED: {
      const d = data as PaymentReceivedPayload;
      const reference = cleanWhatsAppText(d.reference) || 'Invoice';
      const amountPaid = Math.max(0, toFiniteNumber(d.amountPaid) ?? 0);
      const paymentMethod = cleanWhatsAppText(d.paymentMethod);
      const balanceDue = toFiniteNumber(d.balanceDue);
      const paymentDate = formatWhatsAppDate(d.paymentDate);

      const details: string[] = [
        `📋 *Reference:* ${reference}`,
        `✅ *Amount Received:* ${formatWhatsAppCurrency(amountPaid)}`,
      ];
      if (paymentMethod) details.push(`💳 *Payment Method:* ${paymentMethod}`);
      if (paymentDate) details.push(`📅 *Date:* ${paymentDate}`);
      if (balanceDue !== null) details.push(`⚠️ *Balance Due:* ${formatWhatsAppCurrency(Math.max(0, balanceDue))}`);

      return [
        greeting,
        '',
        `Thank you! We have received your payment at *${shop.name}*.`,
        '',
        ...details,
        '',
        ...signOff(shop),
      ].join('\n');
    }

    case WhatsAppEventType.ONSITE_COMPLETION_PIN: {
      const d = data as OnsiteCompletionPinPayload;
      const jobCode = cleanWhatsAppText(d.jobCode) || 'Service Job';
      const device = cleanWhatsAppText(d.device);
      const pin = cleanWhatsAppText(d.pin) || '';
      const expiresInMinutes = Math.max(1, Math.round(toFiniteNumber(d.expiresInMinutes) ?? 30));

      const details: string[] = [`🔢 *Job ID:* ${jobCode}`];
      if (device) details.push(`💻 *Device:* ${device}`);
      details.push(`🔐 *Completion PIN:* *${pin}*`);
      details.push(`⏳ *Valid For:* ${expiresInMinutes} minutes`);

      return [
        greeting,
        '',
        `Our technician has completed your onsite service for *${jobCode}* at *${shop.name}*.`,
        '',
        ...details,
        '',
        'Please share this 6-digit PIN with our technician *only after you have verified the repair*.',
        '',
        ...signOff(shop),
      ].join('\n');
    }

    case WhatsAppEventType.FEEDBACK_COMPLETED: {
      const d = data as FeedbackRequestPayload;
      const customerName = formatCustomerName(d.customerName);
      const jobDisplayId = cleanWhatsAppText(d.jobCode, 40) || 'Service Job';
      const feedbackLink = cleanWhatsAppUrl(d.feedbackLink) || '';
      const googleReviewLink = cleanWhatsAppUrl(d.googleReviewLink) || shop.defaultReviewUrl;

      const lines = [`Hi ${customerName} 👋`];
      if (d.isReminder) {
        lines.push('', 'Just a gentle reminder — we would still love to hear your feedback.');
      }
      lines.push(
        '',
        `Your repair job #${jobDisplayId} has been successfully completed. Thank you for choosing ${shop.name}! We would appreciate your feedback.`,
        '',
        `⭐ Rate your technician and repair experience: ${feedbackLink}`,
        '',
        `You can also leave us a Google review: ${googleReviewLink}`,
        '',
        'Your feedback helps us improve our service. Thank you!',
        `— ${shop.name}`
      );
      return lines.join('\n');
    }

    case WhatsAppEventType.FEEDBACK_NOT_REPAIRABLE: {
      const d = data as FeedbackRequestPayload;
      const customerName = formatCustomerName(d.customerName);
      const jobDisplayId = cleanWhatsAppText(d.jobCode, 40) || 'Service Job';
      const feedbackLink = cleanWhatsAppUrl(d.feedbackLink) || '';
      const googleReviewLink = cleanWhatsAppUrl(d.googleReviewLink) || shop.defaultReviewUrl;

      const lines = [`Hi ${customerName} 👋`];
      if (d.isReminder) {
        lines.push('', 'Just a gentle reminder — we would still love to hear your feedback.');
      }
      lines.push(
        '',
        `Our technician inspected the device for repair job #${jobDisplayId} and it could not be repaired. Thank you for your time and for visiting ${shop.name}! We would appreciate your feedback.`,
        '',
        `⭐ Rate your technician and repair experience: ${feedbackLink}`,
        '',
        `You can also leave us a Google review: ${googleReviewLink}`,
        '',
        'Your feedback helps us improve our service. Thank you!',
        `— ${shop.name}`
      );
      return lines.join('\n');
    }

    default: {
      const _exhaustive: never = eventType;
      throw new Error(`Unhandled WhatsApp event type: ${String(_exhaustive)}`);
    }
  }
}

export interface PendingPaymentReminderInput {
  customerName?: string | null;
  customerContact?: string | null;
  reference?: string | null;
  totalAmount?: number | string | null;
  balanceDue?: number | string | null;
  dueDate?: Date | string | null;
  invoiceId?: string | null;
  jobId?: string | null;
  saleId?: string | null;
}

export interface PendingPaymentReminderRequest {
  action: 'SEND_PENDING_REMINDER';
  phone: string;
  customerName?: string | null;
  reference?: string | null;
  totalAmount?: number | string | null;
  balanceDue?: number | string | null;
  dueDate?: Date | string | null;
  invoiceId?: string;
  jobId?: string;
  saleId?: string;
}

/**
 * Single shared builder for PAYMENT_PENDING template payloads across Web,
 * Mobile (Admin & Receptionist), and Edge Functions so all channels send identical text.
 */
export function buildPendingPaymentReminderPayload(
  input: PendingPaymentReminderInput
): PaymentPendingPayload {
  return {
    customerName: input.customerName ?? null,
    reference: input.reference ?? null,
    totalAmount: input.totalAmount ?? null,
    balanceDue: input.balanceDue ?? 0,
    dueDate: input.dueDate ?? null,
  };
}

/**
 * Builds the canonical notify-on-finance-event request body for pending payment
 * reminders, keeping invoiceId, jobId, and saleId distinct.
 */
export function buildPendingPaymentReminderRequest(
  input: PendingPaymentReminderInput
): PendingPaymentReminderRequest {
  const payload = buildPendingPaymentReminderPayload(input);
  return {
    action: 'SEND_PENDING_REMINDER',
    phone: (input.customerContact || '').trim(),
    ...payload,
    invoiceId: input.invoiceId || undefined,
    jobId: input.jobId || undefined,
    saleId: input.saleId || undefined,
  };
}
