import { Payment } from '@/types/salary';
import { formatCurrency, GRAVITAS_TOKENS } from '@repairshop/shared';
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
  paymentNotes: string
): string {
  const c = GRAVITAS_TOKENS.color;
  const safeRef = escapeHtml(invoice.reference);
  const safeCustomer = escapeHtml(customerName);
  const safeContact = escapeHtml(customerContact) || 'N/A';
  const safeMethod = escapeHtml(paymentMethod);
  const safePayRef = escapeHtml(paymentRef);
  const safeNotes = escapeHtml(paymentNotes);

  return `
    <html>
    <head>
      <title>Money Receipt - ${safeRef}</title>
      <style>
        body { font-family: Arial, sans-serif; padding: 40px; color: ${c.text.primary}; }
        .receipt-container { max-width: 600px; margin: 0 auto; border: 1px solid ${c.border.default}; padding: 30px; border-radius: 8px; }
        .header { text-align: center; margin-bottom: 30px; border-bottom: 2px solid ${c.border.default}; padding-bottom: 20px; }
        .title { font-size: 24px; font-weight: bold; margin: 0; letter-spacing: 2px; text-transform: uppercase; }
        .subtitle { font-size: 14px; color: ${c.text.secondary}; margin-top: 5px; }
        .details-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 30px; }
        .detail-item { font-size: 14px; }
        .detail-label { color: ${c.text.muted}; font-size: 12px; text-transform: uppercase; }
        .detail-value { font-weight: bold; margin-top: 2px; font-size: 15px; }
        .amount-box { background: ${c.canvas.subtle}; padding: 20px; border-radius: 8px; text-align: center; margin-bottom: 30px; border: 1px solid ${c.border.default}; }
        .amount-title { font-size: 14px; color: ${c.text.secondary}; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 5px; }
        .amount-value { font-size: 32px; font-weight: bold; color: ${c.status.success.text}; }
        .summary-box { border-top: 1px dashed ${c.border.control}; padding-top: 20px; font-size: 14px; }
        .summary-row { display: flex; justify-content: space-between; margin-bottom: 8px; padding-bottom: 8px; border-bottom: 1px solid ${c.canvas.subtle}; }
        .summary-row:last-child { border-bottom: none; }
        .summary-row.total { font-weight: bold; font-size: 16px; border-top: 1px solid ${c.text.primary}; padding-top: 8px; }
        .footer { text-align: center; margin-top: 40px; font-size: 12px; color: ${c.text.muted}; }
        .signature { margin-top: 50px; display: flex; justify-content: space-between; }
        .sig-line { width: 150px; border-top: 1px solid ${c.text.primary}; text-align: center; padding-top: 5px; font-size: 12px; }
        @media print {
          body { padding: 0; }
          .receipt-container { border: none; }
        }
      </style>
    </head>
    <body>
      <div class="receipt-container">
        <div class="header">
          <h1 class="title">MONEY RECEIPT</h1>
          <div class="subtitle">Digital Solution - Repair &amp; Service</div>
        </div>

        <div class="details-grid">
          <div class="detail-item">
            <div class="detail-label">Receipt No</div>
            <div class="detail-value">RCPT-${Math.floor(Date.now() / 1000)}</div>
          </div>
          <div class="detail-item">
            <div class="detail-label">Date</div>
            <div class="detail-value">${new Date().toLocaleString('en-IN')}</div>
          </div>
          <div class="detail-item">
            <div class="detail-label">Customer Name</div>
            <div class="detail-value">${safeCustomer}</div>
          </div>
          <div class="detail-item">
            <div class="detail-label">Phone</div>
            <div class="detail-value">${safeContact}</div>
          </div>
          <div class="detail-item">
            <div class="detail-label">Reference (Invoice)</div>
            <div class="detail-value">${safeRef}</div>
          </div>
          <div class="detail-item">
            <div class="detail-label">Payment Mode</div>
            <div class="detail-value">${safeMethod} ${safePayRef ? '(' + safePayRef + ')' : ''}</div>
          </div>
        </div>

        <div class="amount-box">
          <div class="amount-title">Amount Received</div>
          <div class="amount-value">₹${paymentAmount.toFixed(2)}</div>
        </div>

        <div class="summary-box">
          <div class="summary-row">
            <span>Total Bill Amount:</span>
            <span>₹${invoice.grand_total.toFixed(2)}</span>
          </div>
          <div class="summary-row">
            <span>Previously Paid:</span>
            <span>₹${invoice.amount_paid.toFixed(2)}</span>
          </div>
          <div class="summary-row">
            <span>Payment Received:</span>
            <span style="color: ${c.status.success.text}; font-weight: bold;">₹${paymentAmount.toFixed(2)}</span>
          </div>
          <div class="summary-row total">
            <span>Remaining Balance:</span>
            <span style="color: ${c.status.danger.text};">₹${Math.max(0, invoice.balance - paymentAmount).toFixed(2)}</span>
          </div>
        </div>

        ${safeNotes ? `<div style="margin-top: 20px; font-size: 13px; color: ${c.text.secondary};"><strong>Notes:</strong> ${safeNotes}</div>` : ''}

        <div class="signature">
          <div class="sig-line">Customer Signature</div>
          <div class="sig-line">Authorized Signatory</div>
        </div>

        <div class="footer">
          This is a computer-generated receipt and does not require a physical signature.
        </div>
      </div>
    </body>
    </html>
  `;
}
