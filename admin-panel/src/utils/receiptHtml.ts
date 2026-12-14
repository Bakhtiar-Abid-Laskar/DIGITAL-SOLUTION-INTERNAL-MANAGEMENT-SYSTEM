import { Payment } from '@/types/salary';
import { formatCurrency, generateMoneyReceiptHtml, GRAVITAS_TOKENS } from '@repairshop/shared';
import { formatDate } from './formatDate';

/**
 * Escapes HTML special characters so user-derived strings
 * are rendered as inert text, not executable markup.
 */
function escapeHtml(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function generateAdvanceReceiptHtml(
  payment: Payment,
  staffName: string,
  staffRole: string,
  adminName: string
): string {
  const safeName = escapeHtml(staffName);
  const safeRole = escapeHtml(staffRole);
  const safeAdmin = escapeHtml(adminName);
  const safeDesc = escapeHtml(payment.description);
  const c = GRAVITAS_TOKENS.color;

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8"/>
  <title>Advance Salary Receipt - ${safeName}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; font-size: 13px; color: ${c.text.primary}; padding: 40px; max-width: 600px; margin: auto; }
    .header { text-align: center; border-bottom: 2px solid ${c.text.primary}; padding-bottom: 12px; margin-bottom: 24px; }
    .header h1 { font-size: 26px; font-weight: bold; }
    .header h2 { font-size: 13px; color: ${c.text.secondary}; margin-top: 4px; text-transform: uppercase; letter-spacing: 1px; }
    .receipt-box { border: 1px solid ${c.border.default}; border-radius: 8px; padding: 24px; margin-bottom: 24px; }
    .row { display: flex; justify-content: space-between; margin-bottom: 12px; padding-bottom: 12px; border-bottom: 1px solid ${c.canvas.subtle}; }
    .row:last-child { border-bottom: none; margin-bottom: 0; padding-bottom: 0; }
    .label { color: ${c.text.secondary}; }
    .value { font-weight: bold; }
    .amount-highlight { font-size: 22px; color: ${c.text.primary}; }
    .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 50px; }
    .sig-box { border-top: 1px solid ${c.text.primary}; padding-top: 8px; text-align: center; font-size: 12px; color: ${c.text.secondary}; }
    .footer { text-align: center; margin-top: 24px; font-size: 11px; color: ${c.text.muted}; }
  </style>
</head>
<body>
  <div class="header">
    <h1>Digital Solution</h1>
    <h2>Advance Salary Receipt</h2>
  </div>

  <div class="receipt-box">
    <div class="row"><span class="label">Staff Name:</span><span class="value">${safeName}</span></div>
    <div class="row"><span class="label">Role:</span><span class="value" style="text-transform:capitalize">${safeRole}</span></div>
    <div class="row"><span class="label">Date:</span><span class="value">${formatDate(payment.created_at)}</span></div>
    <div class="row"><span class="label">Description:</span><span class="value">${safeDesc || '—'}</span></div>
    <div class="row"><span class="label">Issued By:</span><span class="value">${safeAdmin}</span></div>
    <div class="row"><span class="label">Amount:</span><span class="value amount-highlight">${formatCurrency(payment.amount)}</span></div>
  </div>

  <div class="signatures">
    <div class="sig-box">Employee Signature</div>
    <div class="sig-box">Manager / Admin Signature</div>
  </div>

  <div class="footer">Digital Solution — This is an advance salary payment receipt.</div>
</body>
</html>`;
}

interface MoneyReceiptInvoiceInfo {
  reference: string;
  grand_total: number;
  amount_paid: number;
  balance: number;
}

export function buildMoneyReceiptHtml(
  invoice: MoneyReceiptInvoiceInfo,
  customerName: string,
  customerContact: string,
  paymentAmount: number,
  paymentMethod: string,
  paymentRef: string,
  paymentNotes: string,
  receiptMeta?: {
    receiptCode?: string | null;
    amountPaidBefore?: number;
    balanceDueAfter?: number;
    paidAt?: string | Date | null;
  }
): string {
  const paidBefore = receiptMeta?.amountPaidBefore ?? invoice.amount_paid;
  const balanceAfter =
    receiptMeta?.balanceDueAfter ?? Math.max(0, Number(invoice.balance || 0) - Number(paymentAmount || 0));

  return generateMoneyReceiptHtml({
    receiptCode: receiptMeta?.receiptCode,
    invoiceCode: invoice.reference,
    customerName,
    customerContact,
    paymentAmount,
    paymentMethod,
    paymentReference: paymentRef,
    paymentNotes,
    grandTotal: invoice.grand_total,
    amountPaidBefore: paidBefore,
    balanceDueAfter: balanceAfter,
    paidAt: receiptMeta?.paidAt,
  });
}

export function printHtmlViaIframe(html: string, frameId = 'money-receipt-print-frame'): void {
  if (typeof document === 'undefined') return;
  let iframe = document.getElementById(frameId) as HTMLIFrameElement | null;
  if (!iframe) {
    iframe = document.createElement('iframe');
    iframe.id = frameId;
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';
    document.body.appendChild(iframe);
  }

  const doc = iframe.contentWindow?.document || iframe.contentDocument;
  if (!doc) return;

  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    iframe?.contentWindow?.focus();
    iframe?.contentWindow?.print();
  }, 250);
}
