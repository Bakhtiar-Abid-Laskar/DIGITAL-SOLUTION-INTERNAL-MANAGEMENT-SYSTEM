// svgTemplate.ts — SVG-based invoice renderer.
// Takes the digitalsolution_bill_templete.svg as its immutable visual source of truth.
// Fills tokens, generates dynamic items rows, embeds base64 images, returns
// a complete HTML string (SVG inlined) ready for expo-print or browser.print().
//
// Layout constants verified directly against the SVG file:
//   Items table header bottom border: y=306
//   Items table bottom divider:       y=812
//   Available height for rows:        506px
//   Column X positions (from header text elements):
//     SL:          x=50,  text-anchor=start  → display at x=65 (centre of ~30px col)
//     DESCRIPTION: x=90,  text-anchor=start
//     QTY:         x=480, text-anchor=middle
//     RATE:        x=590, text-anchor=middle
//     AMOUNT:      x=744, text-anchor=end

import { COMPANY, BANK, TERMS } from './companyConfig.ts';
import { LOGO_B64, QR_B64 } from './svgAssets.ts';

// ─── Types ────────────────────────────────────────────────────────────────────

export type SvgLineItem = {
  sn: number;
  description: string;
  serialNumber?: string;
  hsnCode?: string;
  taxPercent?: number;
  qty: number;
  rate: number;      // per-unit selling price snapshotted at bill creation
  amount: number;    // qty * rate
};

export type SvgTotals = {
  subtotal: number;
  discount: number;
  tax: number;
  roundOff?: number;
  total: number;
};

export type SvgInvoiceInput = {
  invoiceNo: string;
  invoiceDate: string;        // ISO date string
  customerName: string;
  customerAddress: string;
  customerPhone: string;
  customerEmail: string;
  customerGstin?: string;
  deviceSerialNumber?: string;
  items: SvgLineItem[];
  totals: SvgTotals;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Indian lakh/crore currency formatting: ₹12,45,678.00 */
const RUPEE = '\u20B9';

function formatINR(n: number): string {
  if (!isFinite(n)) return `${RUPEE}0.00`;
  return RUPEE + Math.abs(n).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** DD/MM/YYYY for Indian locale */
function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(d);
  } catch {
    return iso;
  }
}

/** XML-escape text for safe injection into SVG text nodes */
function x(s: string | number | undefined | null): string {
  if (s == null) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Truncate long strings for fixed-width fields */
function trunc(s: string, maxLen: number): string {
  if (s.length <= maxLen) return s;
  return s.slice(0, maxLen - 1) + '…';
}

// ─── Invoice Number Display Format ────────────────────────────────────────────

/**
 * Returns the financial year string for a given date in Asia/Kolkata (April–March).
 * e.g. April 2026 – March 2027  →  "2026-27"
 */
function getFinancialYear(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const validDate = d && !isNaN(d.getTime()) ? d : new Date();
  let year: number;
  let month: number;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: 'numeric',
    }).formatToParts(validDate);
    year = Number(parts.find(p => p.type === 'year')?.value);
    month = Number(parts.find(p => p.type === 'month')?.value);
    if (!year || !month) throw new Error('Date parts unavailable');
  } catch {
    year = validDate.getFullYear();
    month = validDate.getMonth() + 1;
  }
  if (month >= 4) return `${year}-${String(year + 1).slice(-2)}`;
  return `${year - 1}-${String(year).slice(-2)}`;
}

/**
 * Converts a stored invoice_code to the display format DS/YYYY-YY/NNNN.
 * INV-2026-0066     →  DS/2026-27/0066
 * INV-2026-0066-R1  →  DS/2026-27/0066-R1
 * Already new-format codes are returned unchanged.
 * Unknown formats (e.g. job codes DS-2026-0117) fall back to the stored code.
 */
export function formatInvoiceCodeForDisplay(storedCode: string, invoiceDate?: string): string {
  if (!storedCode) return storedCode;
  if (/^DS\/\d{4}-\d{2}\/\d{4,}(-R\d+)?$/i.test(storedCode)) return storedCode;
  const m = storedCode.match(/^INV-(\d{4})-(\d{4,})(-R\d+)?$/i);
  if (!m) return storedCode;
  const fy = getFinancialYear(invoiceDate || `${m[1]}-06-01T00:00:00Z`);
  return `DS/${fy}/${m[2]}${m[3] || ''}`;
}

// ─── Items Table Generator ────────────────────────────────────────────────────

const ROW_HEIGHT = 22;           // px per row
const FIRST_ROW_Y = 326;         // baseline of first row (20px below y=306 divider)
const MAX_ROWS_PER_PAGE = 22;    // floor(506 / 22) = 23, use 22 for safe margin
const DESC_MAX_CHARS = 52;       // characters before description wraps
const DESC_WRAP_CHARS = 50;      // characters per wrapped line
const DESC_WRAP_DY = 16;         // px offset per tspan wrap line

/**
 * Splits description into SVG tspan lines for wrapping within the DESCRIPTION column.
 * Returns the SVG markup and the total extra height added by wrapping.
 */

function amountToWordsIndian(amount: number): string {
  if (isNaN(amount) || amount === null || amount === undefined) return 'Zero Rupees Only';
  const rounded = Math.round(amount * 100) / 100;
  if (rounded === 0) return 'Zero Rupees Only';
  if (rounded < 0) return 'Minus ' + amountToWordsIndian(Math.abs(rounded));

  const integerPart = Math.floor(rounded);
  const paisePart = Math.round((rounded - integerPart) * 100);

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen'
  ];

  const tens = [
    '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'
  ];

  function convertTwoDigits(num: number): string {
    if (num === 0) return '';
    if (num < 20) return ones[num];
    const t = tens[Math.floor(num / 10)];
    const o = ones[num % 10];
    return o ? `${t} ${o}` : t;
  }

  function convertThreeDigits(num: number): string {
    const h = Math.floor(num / 100);
    const rem = num % 100;
    const hStr = h > 0 ? `${ones[h]} Hundred` : '';
    const remStr = convertTwoDigits(rem);
    if (hStr && remStr) return `${hStr} ${remStr}`;
    return hStr || remStr;
  }

  let n = integerPart;
  const parts: string[] = [];

  const crores = Math.floor(n / 10000000);
  n %= 10000000;

  const lakhs = Math.floor(n / 100000);
  n %= 100000;

  const thousands = Math.floor(n / 1000);
  n %= 1000;

  const remainder = n;

  if (crores > 0) parts.push(`${convertTwoDigits(crores)} Crore`);
  if (lakhs > 0) parts.push(`${convertTwoDigits(lakhs)} Lakh`);
  if (thousands > 0) parts.push(`${convertTwoDigits(thousands)} Thousand`);
  if (remainder > 0) parts.push(convertThreeDigits(remainder));

  const rupeeString = parts.length > 0 ? parts.join(' ') + ' Rupees' : 'Zero Rupees';
  const paiseString = paisePart > 0 ? ` and ${convertTwoDigits(paisePart)} Paise` : '';

  return `${rupeeString}${paiseString} Only`;
}

function formatSubMetaLines(
  hsnCode: string | undefined,
  serialNumber: string | undefined,
  taxPercent: number | undefined
): string[] {
  const parts: string[] = [];
  if (hsnCode) parts.push(`HSN: ${hsnCode}`);
  const sDisplay = (serialNumber && serialNumber.trim()) ? serialNumber.trim() : '—';
  parts.push(`S/N: ${sDisplay}`);
  if (taxPercent !== undefined && taxPercent !== null) parts.push(`GST: ${taxPercent}%`);

  const maxLineLength = 55;
  const lines: string[] = [];
  let currentLine = '';

  for (const part of parts) {
    if (part.length > maxLineLength) {
      if (currentLine) {
        lines.push(currentLine);
        currentLine = '';
      }
      let rem = part;
      while (rem.length > maxLineLength) {
        let breakIdx = rem.lastIndexOf(', ', maxLineLength);
        if (breakIdx === -1) breakIdx = rem.lastIndexOf(' ', maxLineLength);
        if (breakIdx === -1) breakIdx = maxLineLength;
        lines.push(rem.slice(0, breakIdx).trim());
        rem = rem.slice(breakIdx).replace(/^[, ]+/, '').trim();
      }
      if (rem) currentLine = rem;
    } else {
      const candidate = currentLine ? `${currentLine} | ${part}` : part;
      if (candidate.length > maxLineLength && currentLine) {
        lines.push(currentLine);
        currentLine = part;
      } else {
        currentLine = candidate;
      }
    }
  }
  if (currentLine) lines.push(currentLine);
  return lines;
}

function buildDescriptionTspan(
  desc: string,
  serialNumber: string | undefined,
  hsnCode: string | undefined,
  taxPercent: number | undefined,
  baseY: number
): {
  markup: string;
  extraHeight: number;
} {
  if (desc === '(No items)') {
    return {
      markup: `<text x="90" y="${baseY}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" fill="#8a8f9c" font-style="italic">(No items)</text>`,
      extraHeight: 0,
    };
  }

  const words = desc.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > DESC_WRAP_CHARS && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);

  const subLines = formatSubMetaLines(hsnCode, serialNumber, taxPercent);

  let markup = `<text x="90" y="${baseY}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" fill="#1a1a1a">`;
  markup += `<tspan x="90" dy="0">${x(lines[0])}</tspan>`;
  for (let i = 1; i < lines.length; i++) {
    markup += `<tspan x="90" dy="${DESC_WRAP_DY}">${x(lines[i])}</tspan>`;
  }
  for (const sLine of subLines) {
    markup += `<tspan x="90" dy="${DESC_WRAP_DY}" font-size="8.5" fill="#64748B">${x(sLine)}</tspan>`;
  }
  markup += `</text>`;

  const extraHeight = (lines.length - 1) * DESC_WRAP_DY + (subLines.length * DESC_WRAP_DY);
  return { markup, extraHeight };
}


/**
 * Splits terms into SVG tspan lines for wrapping within a fixed ~230px column.
 * Truncates at 3 lines to prevent vertical collision.
 */
function buildTermsTspan(terms: string, baseY: number): string {
  const words = terms.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > 45 && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);

  if (lines.length > 3) {
    lines.length = 3;
    lines[2] = lines[2].replace(/.$/, '…');
  }

  // Typography change: color #7a7f8c for better contrast
  let markup = `<text x="50" y="${baseY}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="8.5" fill="#7a7f8c">`;
  if (lines.length > 0) {
    markup += `<tspan x="50" dy="0">Terms: ${x(lines[0])}</tspan>`;
    for (let i = 1; i < lines.length; i++) {
      markup += `<tspan x="50" dy="12">${x(lines[i])}</tspan>`;
    }
  } else {
    markup += `<tspan x="50" dy="0">Terms: </tspan>`;
  }
  markup += `</text>`;
  return markup;
}

/**
 * Wraps plain text into lines of at most `maxChars` characters, hard-breaking long tokens if needed.
 */
function wrapTextLines(text: string, maxChars: number, maxLines: number): string[] {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return ['—'];
  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (word.length > maxChars) {
      if (current) {
        lines.push(current);
        current = '';
      }
      for (let i = 0; i < word.length; i += maxChars) {
        lines.push(word.slice(i, i + maxChars));
      }
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);

  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = lines[maxLines - 1].slice(0, Math.max(1, maxChars - 1)) + '…';
  }
  return lines;
}

/**
 * Generates SVG rows for the items-area group.
 * Returns the markup for page 1 items and remaining items for page 2+.
 */
function buildItemRows(items: SvgLineItem[], startRowY: number = FIRST_ROW_Y): { page1Markup: string; overflow: SvgLineItem[]; finalY: number } {
  let markup = '';
  let currentY = startRowY;
  let rowIndex = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const bgFill = rowIndex % 2 === 0 ? '#f7f9fd' : '#ffffff';

    // Pre-calculate description wrapping
    const { markup: descMarkup, extraHeight } = buildDescriptionTspan(
      item.description,
      item.serialNumber,
      item.hsnCode,
      item.taxPercent,
      currentY
    );

    const rowH = ROW_HEIGHT + extraHeight;

    // Check if this row fits on page 1
    // 812 is the bottom divider Y; leave 2px margin
    if (currentY + rowH > 812) {
      return { page1Markup: markup, overflow: items.slice(i), finalY: currentY };
    }

    // Alternate row background stripe
    markup += `<rect x="50" y="${currentY - 15}" width="694" height="${rowH}" fill="${bgFill}" opacity="0.6"/>`;

    // SL number — centred in ~40px column starting at x=50
    markup += `<text x="65" y="${currentY}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" fill="#3a3f4c" text-anchor="middle">${x(item.sn)}</text>`;

    // DESCRIPTION (with tspan wrapping)
    markup += descMarkup;

    // QTY — centred at x=480
    markup += `<text x="480" y="${currentY}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" fill="#3a3f4c" text-anchor="middle">${x(item.qty)}</text>`;

    // RATE — centred at x=590
    markup += `<text x="590" y="${currentY}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" fill="#3a3f4c" text-anchor="middle">${x(formatINR(item.rate))}</text>`;

    // AMOUNT — right-anchored at x=744
    markup += `<text x="744" y="${currentY}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" fill="#1a1a1a" font-weight="700" text-anchor="end">${x(formatINR(item.amount))}</text>`;

    // Thin bottom separator line for each row (darkened for better definition)
    markup += `<line x1="50" y1="${currentY - 15 + rowH}" x2="744" y2="${currentY - 15 + rowH}" stroke="#8a8f9c" stroke-width="1.0"/>`;

    currentY += rowH;
    rowIndex++;
  }

  return { page1Markup: markup, overflow: [], finalY: currentY };
}

// ─── SVG Template (single page) ───────────────────────────────────────────────

/**
 * Returns the filled SVG string for one page.
 * On overflow pages: isFirstPage=false hides the header block and shows a continuation note.
 * showTotals=false hides the totals+payment section (used on intermediate overflow pages).
 */
function buildSvgPage(
  input: SvgInvoiceInput,
  itemsMarkup: string,
  showTotals: boolean,
  isFirstPage: boolean,
  pageLabel?: string,
  finalY: number = 838,
  billToExtraY: number = 0
): string {
  const {
    invoiceNo, invoiceDate, customerName, customerAddress,
    customerPhone, customerEmail, customerGstin, deviceSerialNumber,
    totals,
  } = input;

  // Replace tokens
  const companyName    = x(trunc(COMPANY.name, 35));
  const companyTagline = x(trunc(COMPANY.tagline, 55));
  const companyAddress = x(trunc(COMPANY.address, 65));
  const companyPhone   = x(COMPANY.phone);
  const companyEmail   = x(COMPANY.email);
  const companyGst     = COMPANY.gstNumber ? x(COMPANY.gstNumber) : '';

  const invNo   = x(formatInvoiceCodeForDisplay(invoiceNo || '—', invoiceDate));
  const invDate = x(formatDate(invoiceDate));

  const nameLines    = wrapTextLines(customerName || 'Walk-in Customer', 28, 2);
  const addressLines = wrapTextLines(customerAddress || '—', 46, 4);
  const contactRaw   = customerEmail ? `Ph: ${customerPhone || '—'}  |  ${customerEmail}` : `Ph: ${customerPhone || '—'}`;
  const contactLines = wrapTextLines(contactRaw, 48, 2);
  const nameExtraY    = (nameLines.length - 1) * 17;
  const addrExtraY    = (addressLines.length - 1) * 14;
  const addrStartY    = 232 + nameExtraY;
  const contactStartY = 248 + nameExtraY + addrExtraY;

  const clientNameTspans = nameLines
    .map((line, i) => `<tspan x="63" dy="${i === 0 ? 0 : 17}">${x(line)}</tspan>`)
    .join('');
  const clientAddressTspans = addressLines
    .map((line, i) => `<tspan x="63" dy="${i === 0 ? 0 : 14}">${x(line)}</tspan>`)
    .join('');
  const clientContactTspans = contactLines
    .map((line, i) => `<tspan x="63" dy="${i === 0 ? 0 : 14}">${x(line)}</tspan>`)
    .join('');
  const clientGstin   = x(customerGstin || '—');
  const deviceSerialNo = deviceSerialNumber ? x(trunc(deviceSerialNumber, 36)) : '';

  const subtotalVal  = Math.round((Number(totals.subtotal) || 0) * 100) / 100;
  const discountVal  = Math.round((Number(totals.discount) || 0) * 100) / 100;
  const taxVal       = Math.round((Number(totals.tax) || 0) * 100) / 100;
  const exactTotal   = Math.round(Math.max(0, subtotalVal - discountVal + taxVal) * 100) / 100;
  const computedTotal = totals.total !== undefined && totals.total !== null
    ? Math.round(Number(totals.total) * 100) / 100
    : Math.round(exactTotal);
  const roundOffVal  = totals.roundOff !== undefined && totals.roundOff !== null
    ? Math.round(Number(totals.roundOff) * 100) / 100
    : Math.round((computedTotal - exactTotal) * 100) / 100;

  const subtotalTxt  = x(formatINR(subtotalVal));
  const discountTxt  = x(discountVal > 0 ? `- ${formatINR(discountVal)}` : '—');
  const taxTxt       = x(formatINR(taxVal));
  const roundOffTxt  = x(
    roundOffVal > 0
      ? `+${formatINR(roundOffVal)}`
      : roundOffVal < 0
        ? `-${formatINR(Math.abs(roundOffVal))}`
        : `${RUPEE}0.00`
  );
  const totalTxt     = x(formatINR(computedTotal));

  const bankName  = x(BANK.name);
  const accountNo = x(BANK.accountNo);
  const ifscCode  = x(BANK.ifsc);
  const upiId     = x(BANK.upiId);
  const terms     = x(trunc(TERMS, 120));

  // For continuation pages, show a "Continued..." watermark and page label in the items area
  const continuedNote = !isFirstPage
    ? `<text x="397" y="325" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="11" fill="#8a8f9c" text-anchor="middle" font-style="italic">${x(pageLabel || 'Continued from previous page')}</text>`
    : '';

  // Make totals position dynamic based on item count, minimum at 450
  const baseTotalsY = Math.max(finalY + 40, 450);

  // The totals + payment section (only on last page)
  const totalsSection = showTotals ? `
  <!-- ===================== PAYMENT DETAILS + QR   |   TOTALS ===================== -->
  <polygon points="56,${baseTotalsY} 62,${baseTotalsY+3.5} 62,${baseTotalsY+10.5} 56,${baseTotalsY+14} 50,${baseTotalsY+10.5} 50,${baseTotalsY+3.5}" fill="#1447b5"/>
  <text x="68" y="${baseTotalsY+11}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" font-weight="800" letter-spacing="1.5" fill="#0b1f6b">PAYMENT DETAILS</text>

  <text id="bank-name"  x="50" y="${baseTotalsY+32}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10" fill="#5a5f6e">Bank:  ${bankName}</text>
  <text id="account-no" x="50" y="${baseTotalsY+48}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10" fill="#5a5f6e">A/C No:  ${accountNo}</text>
  <text id="ifsc"       x="50" y="${baseTotalsY+64}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10" fill="#5a5f6e">IFSC:  ${ifscCode}</text>
  <text id="upi"        x="50" y="${baseTotalsY+80}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10" fill="#5a5f6e">UPI:  ${upiId}</text>
  ${buildTermsTspan(TERMS, baseTotalsY+98)}

  <rect x="296" y="${baseTotalsY-2}" width="98" height="98" rx="8" fill="#fbfcfe" stroke="#1447b5" stroke-width="1.2" stroke-dasharray="4 3" filter="url(#softShadow)"/>
  <polygon points="296,${baseTotalsY+14} 296,${baseTotalsY-2} 312,${baseTotalsY-2}" fill="url(#headerBlue)" opacity="0.6"/>
  <image id="payment-qr" href="${QR_B64}" x="304" y="${baseTotalsY+6}" width="82" height="82" preserveAspectRatio="xMidYMid meet"/>
  <text x="345" y="${baseTotalsY+112}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="9" fill="#8a8f9c" text-anchor="middle">Scan to Pay</text>

  <line x1="474" y1="${baseTotalsY}" x2="744" y2="${baseTotalsY}" stroke="#e4e9f4" stroke-width="1"/>

  <text x="474" y="${baseTotalsY+18}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" fill="#5a5f6e">Subtotal</text>
  <text id="subtotal" x="744" y="${baseTotalsY+18}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" fill="#1a1a1a" font-weight="700" text-anchor="end">${subtotalTxt}</text>

  <text x="474" y="${baseTotalsY+34}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" fill="#5a5f6e">Discount</text>
  <text id="discount" x="744" y="${baseTotalsY+34}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" fill="#1a1a1a" font-weight="600" text-anchor="end">${discountTxt}</text>

  <text x="474" y="${baseTotalsY+50}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" fill="#5a5f6e">Tax / GST</text>
  <text id="tax" x="744" y="${baseTotalsY+50}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" fill="#1a1a1a" font-weight="600" text-anchor="end">${taxTxt}</text>

  <text x="474" y="${baseTotalsY+66}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" fill="#5a5f6e">Round Off</text>
  <text id="round-off" x="744" y="${baseTotalsY+66}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" fill="#5a5f6e" font-weight="600" text-anchor="end">${roundOffTxt}</text>

  <line x1="474" y1="${baseTotalsY+74}" x2="744" y2="${baseTotalsY+74}" stroke="#e4e9f4" stroke-width="1"/>

  <rect x="474" y="${baseTotalsY+80}" width="270" height="34" rx="6" fill="url(#headerBlue)" filter="url(#softShadow)"/>
  <polygon points="474,${baseTotalsY+80} 490,${baseTotalsY+80} 474,${baseTotalsY+90}" fill="#ffffff" opacity="0.18"/>
  <text x="490" y="${baseTotalsY+102}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="13" font-weight="800" fill="#ffffff">Total</text>
  <text id="total" x="730" y="${baseTotalsY+102}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="15" font-weight="800" fill="#ffffff" text-anchor="end">${totalTxt}</text>

  <text id="amount-in-words" x="397" y="${baseTotalsY+128}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="9" font-weight="600" fill="#3a3f4c" text-anchor="middle">
    <tspan fill="#64748B" font-weight="400">Amount in Words: </tspan>${x(amountToWordsIndian(computedTotal))}
  </text>

  <!-- ===================== CLOSING NOTES ===================== -->
  <text x="397" y="${baseTotalsY+146}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="13" font-weight="700" fill="#0b1f6b" text-anchor="middle">Thank you for your business!</text>
  <text x="397" y="${baseTotalsY+164}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="9.5" font-style="italic" fill="#8a8f9c" text-anchor="middle">This is a computer generated document and does not require a signature.</text>
  ` : '';

  return `<svg width="794" height="1123" viewBox="0 0 794 1123" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">

  <defs>
    <linearGradient id="headerBlue" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0b1f6b"/>
      <stop offset="55%" stop-color="#1447b5"/>
      <stop offset="100%" stop-color="#3fa9f5"/>
    </linearGradient>
    <linearGradient id="darkGray" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4a4a4a"/>
      <stop offset="100%" stop-color="#161616"/>
    </linearGradient>
    <linearGradient id="accentStrip" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#0b1f6b"/>
      <stop offset="50%" stop-color="#2f8fe0"/>
      <stop offset="100%" stop-color="#1a1a1a"/>
    </linearGradient>
    <linearGradient id="edgeBar" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#0b1f6b"/>
      <stop offset="50%" stop-color="#2f8fe0"/>
      <stop offset="100%" stop-color="#1a1a1a"/>
    </linearGradient>
    <filter id="softShadow" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="0" dy="3" stdDeviation="6" flood-color="#0b1f6b" flood-opacity="0.10"/>
    </filter>
  </defs>

  <!-- PAGE BACKGROUND -->
  <rect x="0" y="0" width="794" height="1123" fill="#ffffff"/>

  <!-- spine edge accent -->
  <rect x="0" y="0" width="5" height="1123" fill="url(#edgeBar)"/>

  <!-- faint geometric watermark hexagons -->
  <polygon points="397,340 500,401 500,523 397,584 294,523 294,401" fill="none" stroke="#0b1f6b" stroke-width="2" opacity="0.015"/>
  <polygon points="397,378 470,421 470,504 397,547 324,504 324,421" fill="none" stroke="#0b1f6b" stroke-width="2" opacity="0.015"/>

  <!-- CORNER MOTIF: TOP-LEFT -->
  <g id="corner-tl">
    <polygon points="0,0 160,0 0,120" fill="url(#headerBlue)"/>
    <polygon points="0,0 95,0 0,72" fill="url(#darkGray)" opacity="0.92"/>
    <polygon points="0,0 160,0 0,120" fill="none" stroke="#ffffff" stroke-width="1" opacity="0.25"/>
    <polygon points="18,68 52,49 86,68 86,105 52,124 18,105" fill="none" stroke="#ffffff" stroke-width="1.2" opacity="0.4"/>
    <polygon points="70,100 102,82 134,100 134,133 102,151 70,133" fill="none" stroke="#3fa9f5" stroke-width="1.1" opacity="0.32"/>
    <circle cx="160" cy="22" r="3" fill="#3fa9f5" opacity="0.7"/>
    <circle cx="176" cy="33" r="2.2" fill="#1447b5" opacity="0.6"/>
    <circle cx="191" cy="18" r="2" fill="#0b1f6b" opacity="0.5"/>
    <line x1="160" y1="22" x2="176" y2="33" stroke="#3fa9f5" stroke-width="1" opacity="0.4"/>
    <line x1="176" y1="33" x2="191" y2="18" stroke="#1447b5" stroke-width="1" opacity="0.4"/>
  </g>

  <!-- CORNER MOTIF: TOP-RIGHT -->
  <g id="corner-tr">
    <polygon points="794,0 644,0 794,34" fill="url(#accentStrip)" opacity="0.88"/>
    <polygon points="794,0 706,0 794,20" fill="url(#darkGray)" opacity="0.8"/>
    <polygon points="794,0 644,0 794,34" fill="none" stroke="#ffffff" stroke-width="1" opacity="0.22"/>
    <polygon points="758,52 778,41 798,52 798,74 778,85 758,74" fill="none" stroke="#1447b5" stroke-width="1" opacity="0.28"/>
    <polygon points="758,98 778,87 798,98 798,120 778,131 758,120" fill="none" stroke="#3fa9f5" stroke-width="1" opacity="0.24"/>
    <circle cx="770" cy="140" r="2.4" fill="#3fa9f5" opacity="0.5"/>
    <circle cx="782" cy="152" r="1.8" fill="#1447b5" opacity="0.45"/>
    <line x1="770" y1="140" x2="782" y2="152" stroke="#3fa9f5" stroke-width="1" opacity="0.35"/>
  </g>

  <!-- CORNER MOTIF: BOTTOM-LEFT -->
  <g id="corner-bl">
    <polygon points="0,1123 150,1123 0,1089" fill="url(#accentStrip)" opacity="0.88"/>
    <polygon points="0,1123 88,1123 0,1103" fill="url(#darkGray)" opacity="0.8"/>
    <polygon points="0,1123 150,1123 0,1089" fill="none" stroke="#ffffff" stroke-width="1" opacity="0.22"/>
    <polygon points="36,1071 16,1082 -4,1071 -4,1049 16,1038 36,1049" fill="none" stroke="#1447b5" stroke-width="1" opacity="0.28"/>
    <polygon points="36,1025 16,1036 -4,1025 -4,1003 16,992 36,1003" fill="none" stroke="#3fa9f5" stroke-width="1" opacity="0.24"/>
  </g>

  <!-- CORNER MOTIF: BOTTOM-RIGHT -->
  <g id="corner-br">
    <polygon points="794,1123 634,1123 794,1003" fill="url(#headerBlue)"/>
    <polygon points="794,1123 699,1123 794,1051" fill="url(#darkGray)" opacity="0.92"/>
    <polygon points="794,1123 634,1123 794,1003" fill="none" stroke="#ffffff" stroke-width="1" opacity="0.25"/>
    <polygon points="776,1055 742,1074 708,1055 708,1018 742,999 776,1018" fill="none" stroke="#ffffff" stroke-width="1.2" opacity="0.4"/>
    <polygon points="724,1023 692,1041 660,1023 660,990 692,972 724,990" fill="none" stroke="#3fa9f5" stroke-width="1.1" opacity="0.32"/>
  </g>

  ${isFirstPage ? `
  <!-- ===================== HEADER ===================== -->
  <rect x="40" y="26" width="102" height="102" rx="14" fill="#ffffff" filter="url(#softShadow)"/>
  <image id="company-logo" href="${LOGO_B64}" x="52" y="38" width="78" height="78" preserveAspectRatio="xMidYMid meet"/>

  <text id="company-name" x="160" y="62" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="22" font-weight="800" fill="#0b1f6b">${companyName}</text>
  <text id="company-tagline" x="160" y="80" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10" letter-spacing="1.5" fill="#5b7bb8">${companyTagline}</text>
  <text id="company-address" x="160" y="99" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10" fill="#5a5f6e">${companyAddress}</text>
  <text id="company-contact" x="160" y="114" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10" fill="#5a5f6e">Ph: ${companyPhone}  |  ${companyEmail}</text>
  ${companyGst ? `<text id="company-gst" x="160" y="129" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10" fill="#5a5f6e">GST NO: <tspan font-weight="700" fill="#1a1a1a">${companyGst}</tspan></text>` : ''}

  <line x1="565" y1="36" x2="565" y2="122" stroke="#e4e9f4" stroke-width="1"/>

  <text x="738" y="62" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="22" font-weight="800" fill="#0b1f6b" text-anchor="end">TAX INVOICE</text>
  <rect x="626" y="72" width="112" height="3" fill="url(#accentStrip)"/>
  <text id="invoice-no" x="738" y="94" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" fill="#3a3f4c" text-anchor="end">INV NO:  <tspan font-weight="700" fill="#1a1a1a">${invNo}</tspan></text>
  <text id="invoice-date" x="738" y="110" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" fill="#3a3f4c" text-anchor="end">DATE:  <tspan font-weight="700" fill="#1a1a1a">${invDate}</tspan></text>

  <!-- ===================== BILL TO ===================== -->
  <rect x="38" y="156" width="706" height="${104 + billToExtraY}" rx="10" fill="#f7f9fd" filter="url(#softShadow)"/>
  <polygon points="726,156 744,156 744,174" fill="url(#accentStrip)" opacity="0.55"/>
  <polygon points="38,${244 + billToExtraY} 38,${260 + billToExtraY} 56,${260 + billToExtraY}" fill="url(#accentStrip)" opacity="0.35"/>
  <polygon points="63,180 69,183.5 69,190.5 63,194 57,190.5 57,183.5" fill="#1447b5"/>
  <text x="76" y="191" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" font-weight="800" letter-spacing="1.5" fill="#0b1f6b">BILLED TO</text>

  <text id="client-name" x="63" y="214" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="15" font-weight="700" fill="#1a1a1a">${clientNameTspans}</text>
  <text id="client-address" x="63" y="${addrStartY}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" fill="#5a5f6e">${clientAddressTspans}</text>
  <text id="client-contact" x="63" y="${contactStartY}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" fill="#5a5f6e">${clientContactTspans}</text>
  <text id="client-gstin-label" x="420" y="214" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" font-weight="700" fill="#0b1f6b">GSTIN</text>
  <text id="client-gstin-value" x="420" y="230" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="11.5" font-weight="700" fill="#1a1a1a">${clientGstin}</text>
  ${deviceSerialNo ? `<text id="device-serial" x="420" y="248" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" fill="#5a5f6e">Device S/N: <tspan font-weight="700" fill="#1a1a1a">${deviceSerialNo}</tspan></text>` : ''}
  ` : `
  <!-- Continuation page header note -->
  <text x="397" y="80" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="14" font-weight="800" fill="#0b1f6b" text-anchor="middle">${companyName}</text>
  <text x="738" y="80" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" fill="#3a3f4c" text-anchor="end">INV NO:  <tspan font-weight="700" fill="#1a1a1a">${invNo}</tspan></text>
  <line x1="38" y1="150" x2="756" y2="150" stroke="#e4e9f4" stroke-width="1"/>
  `}

  <!-- ===================== ITEMS TABLE ===================== -->
  <text x="50"  y="${298 + (isFirstPage ? billToExtraY : 0)}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" font-weight="800" letter-spacing="1" fill="#0b1f6b">SL</text>
  <text x="90"  y="${298 + (isFirstPage ? billToExtraY : 0)}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" font-weight="800" letter-spacing="1" fill="#0b1f6b">DESCRIPTION</text>
  <text x="480" y="${298 + (isFirstPage ? billToExtraY : 0)}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" font-weight="800" letter-spacing="1" fill="#0b1f6b" text-anchor="middle">QTY</text>
  <text x="590" y="${298 + (isFirstPage ? billToExtraY : 0)}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" font-weight="800" letter-spacing="1" fill="#0b1f6b" text-anchor="middle">RATE</text>
  <text x="744" y="${298 + (isFirstPage ? billToExtraY : 0)}" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10.5" font-weight="800" letter-spacing="1" fill="#0b1f6b" text-anchor="end">AMOUNT</text>
  <rect x="50" y="${306 + (isFirstPage ? billToExtraY : 0)}" width="694" height="2" fill="url(#accentStrip)"/>

  <g id="items-area">
    ${continuedNote}
    ${itemsMarkup}
  </g>
  <line x1="50" y1="${finalY}" x2="744" y2="${finalY}" stroke="#e4e9f4" stroke-width="1"/>

  ${totalsSection}

  <!-- ===================== CONTACT ICON ROW (fixed brand details) ===================== -->
  <!-- Phone -->
  <circle cx="74" cy="1042" r="14" fill="url(#headerBlue)"/>
  <g transform="translate(66.6,1034.6) scale(0.6)">
    <path fill="#ffffff" d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/>
  </g>
  <text x="96" y="1038" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10" fill="#3a3f4c">7002204047</text>
  <text x="96" y="1051" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="10" fill="#3a3f4c">7002611748</text>

  <!-- Email -->
  <circle cx="305" cy="1042" r="14" fill="url(#headerBlue)"/>
  <g transform="translate(297.6,1034.6) scale(0.6)">
    <path fill="#ffffff" d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/>
  </g>
  <text x="327" y="1046" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="9.2" fill="#3a3f4c">digitalsolutionsilchar@gmail.com</text>

  <!-- Location -->
  <circle cx="536" cy="1042" r="14" fill="url(#headerBlue)"/>
  <g transform="translate(528.6,1034.6) scale(0.6)">
    <path fill="#ffffff" d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/>
  </g>
  <text x="558" y="1038" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="9.2" fill="#3a3f4c">Rangirkhari, Tarani Road,</text>
  <text x="558" y="1051" font-family="Inter, Roboto, 'Noto Sans', 'Segoe UI', Arial, sans-serif" font-size="9.2" fill="#3a3f4c">Silchar-788005, Cachar, Assam</text>

  <!-- FOOTER SEAL -->
  <line x1="170" y1="1088" x2="624" y2="1088" stroke="#e4e9f4" stroke-width="1"/>
  <g transform="translate(397,1088) rotate(45)">
    <rect x="-7" y="-7" width="14" height="14" rx="3" fill="url(#headerBlue)"/>
  </g>
  <circle cx="358" cy="1088" r="2.5" fill="#3fa9f5" opacity="0.7"/>
  <circle cx="436" cy="1088" r="2.5" fill="#3fa9f5" opacity="0.7"/>
  <circle cx="330" cy="1088" r="1.8" fill="#1447b5" opacity="0.5"/>
  <circle cx="464" cy="1088" r="1.8" fill="#1447b5" opacity="0.5"/>
  <rect x="0" y="1121" width="794" height="2" fill="url(#accentStrip)"/>

</svg>`;
}

// ─── Safety checks ────────────────────────────────────────────────────────────

/**
 * Scans the final SVG string for unfilled tokens or raw file references.
 * Throws loudly rather than silently shipping a broken invoice.
 */
function assertClean(svg: string): void {
  if (/\{\{[A-Z_]+\}\}/.test(svg)) {
    throw new Error('[svgTemplate] Unfilled placeholder token detected in rendered SVG.');
  }
  if (/href="[^"]+\.(png|jpg|jpeg|svg)"/.test(svg)) {
    throw new Error('[svgTemplate] Raw file href reference found in rendered SVG — base64 embedding failed.');
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Renders a complete HTML document with one or more SVG pages inlined.
 * Multi-page (>22 items) produces multiple <svg> blocks, each wrapped in
 * a print-page div with page-break-after: always.
 *
 * The HTML wrapper is sized to A4 with zero margins and renders correctly
 * via expo-print (WebKit) and browser window.print().
 */
export function renderSvgInvoice(input: SvgInvoiceInput): string {
  if (!input.items || input.items.length === 0) {
    // Edge case: zero items — render a single page with an empty table note
    input = {
      ...input,
      items: [{
        sn: 1, description: '(No items)', qty: 0, rate: 0, amount: 0,
      }],
    };
  }

  const displayInvoiceNo = formatInvoiceCodeForDisplay(input.invoiceNo, input.invoiceDate);

  const nameLines = wrapTextLines(input.customerName || 'Walk-in Customer', 28, 2);
  const addressLines = wrapTextLines(input.customerAddress || '—', 46, 4);
  const contactRaw = input.customerEmail
    ? `Ph: ${input.customerPhone || '—'}  |  ${input.customerEmail}`
    : `Ph: ${input.customerPhone || '—'}`;
  const contactLines = wrapTextLines(contactRaw, 48, 2);
  const billToExtraY =
    (nameLines.length - 1) * 17 +
    (addressLines.length - 1) * 14 +
    (contactLines.length - 1) * 14;

  const pages: string[] = [];
  let remaining = [...input.items];
  let pageNum = 0;

  while (remaining.length > 0 || pageNum === 0) {
    const isFirstPage = pageNum === 0;
    const { page1Markup, overflow, finalY } = buildItemRows(
      remaining,
      FIRST_ROW_Y + (isFirstPage ? billToExtraY : 0)
    );
    const isLastPage = overflow.length === 0;

    const pageLabel = pageNum > 0
      ? `Continued from page ${pageNum} — Invoice ${displayInvoiceNo}`
      : undefined;

    const svgContent = buildSvgPage(
      input,
      page1Markup,
      isLastPage,     // show totals only on the last page
      isFirstPage,
      pageLabel,
      finalY,
      isFirstPage ? billToExtraY : 0
    );

    assertClean(svgContent);
    pages.push(svgContent);

    remaining = overflow;
    pageNum++;

    if (overflow.length === 0) break;
  }

  const pageWraps = pages.map((svg, i) => `
    <div class="print-page" style="page-break-after: ${i < pages.length - 1 ? 'always' : 'avoid'};">
      ${svg}
    </div>`).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Invoice ${x(displayInvoiceNo)} — ${COMPANY.name}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    @page { size: A4 portrait; margin: 0; }
    body { background: #f0f0f0; font-family: 'Inter', 'Roboto', 'Noto Sans', 'Segoe UI', Arial, sans-serif; }
    .print-page { 
      width: 210mm; 
      height: 297mm; 
      display: block; 
      overflow: hidden; 
      page-break-inside: avoid; 
      break-inside: avoid; 
    }
    .print-page svg { display: block; width: 210mm; height: 297mm; }
    @media print {
      html, body { 
        background: #fff; 
        margin: 0; 
        padding: 0; 
        -webkit-print-color-adjust: exact; 
        print-color-adjust: exact; 
      }
      .print-page { 
        box-shadow: none; 
        margin: 0; 
      }
    }
    @media screen {
      body { padding: 20px; }
      .print-page { 
        margin: 0 auto 20px; 
        box-shadow: 0 4px 24px rgba(0,0,0,0.15);
        background: #fff;
      }
    }
  </style>
</head>
<body>
  ${pageWraps}
</body>
</html>`;
}
