import fs from 'node:fs';
import path from 'node:path';
import {
  buildPendingPaymentReminderPayload,
  buildPendingPaymentReminderRequest,
  buildWhatsAppLink,
  buildWhatsAppMessage,
  cleanWhatsAppText,
  formatCustomerName,
  formatSignedWhatsAppCurrency,
  formatWhatsAppCurrency,
  formatWhatsAppDate,
  formatWhatsAppDateTime,
  normalizePhoneForWhatsApp,
  SHOP_CONFIG,
  WhatsAppEventType,
} from './whatsappTemplates';

function findRepoRoot(startDir: string): string {
  let dir = startDir;
  for (let i = 0; i < 8; i++) {
    if (fs.existsSync(path.join(dir, 'packages/shared/src/shopConfig.ts'))) return dir;
    dir = path.resolve(dir, '..');
  }
  throw new Error(`Could not locate repo root from ${startDir}`);
}

describe('Shared WhatsApp Templates & Formatters (@repairshop/shared)', () => {
  describe('Shared Formatters', () => {
    it('capitalizes customer names and falls back safely', () => {
      expect(formatCustomerName('  rahul   sharma  ')).toBe('Rahul Sharma');
      expect(formatCustomerName('PRIYA DAS')).toBe('Priya Das');
      expect(formatCustomerName('')).toBe('Customer');
      expect(formatCustomerName(null)).toBe('Customer');
      expect(formatCustomerName('undefined')).toBe('Customer');
      expect(formatCustomerName('null')).toBe('Customer');
    });

    it('sanitizes missing/literal-null strings cleanly', () => {
      expect(cleanWhatsAppText(null)).toBeNull();
      expect(cleanWhatsAppText(undefined)).toBeNull();
      expect(cleanWhatsAppText('   ')).toBeNull();
      expect(cleanWhatsAppText('null')).toBeNull();
      expect(cleanWhatsAppText('undefined')).toBeNull();
      expect(cleanWhatsAppText('—')).toBeNull();
      expect(cleanWhatsAppText('  Dell   Latitude  ')).toBe('Dell Latitude');
    });

    it('formats Indian currency uniformly with commas and 2 decimals', () => {
      expect(formatWhatsAppCurrency(1250)).toBe('₹1,250.00');
      expect(formatWhatsAppCurrency('13060.5')).toBe('₹13,060.50');
      expect(formatWhatsAppCurrency(-50)).toBe('-₹50.00');
      expect(formatWhatsAppCurrency(null)).toBe('₹0.00');
      expect(formatWhatsAppCurrency(NaN)).toBe('₹0.00');

      expect(formatSignedWhatsAppCurrency(3.3)).toBe('+₹3.30');
      expect(formatSignedWhatsAppCurrency(-1)).toBe('-₹1.00');
      expect(formatSignedWhatsAppCurrency(0)).toBeNull();
    });

    it('formats dates strictly in Asia/Kolkata timezone', () => {
      // 2026-11-01 20:30:00 UTC is 2026-11-02 02:00:00 AM IST
      expect(formatWhatsAppDate('2026-11-01T20:30:00Z')).toBe('02 Nov 2026');
      expect(formatWhatsAppDateTime('2026-11-01T20:30:00Z')).toContain('02 Nov 2026');
      expect(formatWhatsAppDate('invalid-date')).toBeNull();
      expect(formatWhatsAppDate(null)).toBeNull();
    });

    it('normalizes phone numbers to E.164 digits and builds identical wa.me / native links', () => {
      expect(normalizePhoneForWhatsApp('9876543210')).toBe('919876543210');
      expect(normalizePhoneForWhatsApp('09876543210')).toBe('919876543210');
      expect(normalizePhoneForWhatsApp('+91 98765-43210')).toBe('919876543210');
      expect(normalizePhoneForWhatsApp('447911123456')).toBe('447911123456');
      expect(normalizePhoneForWhatsApp('12345')).toBeNull();
      expect(normalizePhoneForWhatsApp('')).toBeNull();

      expect(buildWhatsAppLink('9876543210', 'Hello Rahul!')).toBe(
        'https://wa.me/919876543210?text=Hello%20Rahul!'
      );
      expect(buildWhatsAppLink('9876543210', 'Hello Rahul!', { scheme: 'native' })).toBe(
        'whatsapp://send?phone=919876543210&text=Hello%20Rahul!'
      );
      expect(buildWhatsAppLink('invalid', 'Hello')).toBeNull();
    });
  });

  describe('Event Templates & Channel Consistency', () => {
    it('builds JOB_CREATED message cleanly with optional fields omitted safely', () => {
      const msg = buildWhatsAppMessage(WhatsAppEventType.JOB_CREATED, {
        customerName: 'amit verma',
        jobCode: 'DS-2026-0117',
        device: 'Laptop',
        issue: 'No display',
        itemsReceived: 'Charger + Bag',
        advanceAmount: 500,
      });

      expect(msg).toContain('Hello Amit Verma,');
      expect(msg).toContain(`registered with *${SHOP_CONFIG.name}*`);
      expect(msg).toContain('📋 *Job Code:* DS-2026-0117');
      expect(msg).toContain('📱 *Device:* Laptop');
      expect(msg).toContain('⚠️ *Reported Issue:* No display');
      expect(msg).toContain('📦 *Items Received:* Charger + Bag');
      expect(msg).toContain('💰 *Advance Paid:* ₹500.00');
      expect(msg).toContain(`Thank you, ${SHOP_CONFIG.name}`);

      const minimal = buildWhatsAppMessage(WhatsAppEventType.JOB_CREATED, {
        customerName: undefined,
        jobCode: 'DS-2026-0118',
        device: 'undefined',
        issue: null,
        advanceAmount: 0,
      });
      expect(minimal).toContain('Hello Customer,');
      expect(minimal).not.toContain('undefined');
      expect(minimal).not.toContain('null');
      expect(minimal).not.toContain('Advance Paid');
      expect(minimal).not.toContain('Items Received');
    });

    it('builds ESTIMATE_READY and JOB_APPROVED consistently', () => {
      const est = buildWhatsAppMessage(WhatsAppEventType.ESTIMATE_READY, {
        customerName: 'sona roy',
        jobCode: 'DS-2026-0120',
        device: 'iPhone 13',
        estimateAmount: 4500,
        notes: 'Display replacement',
      });
      expect(est).toContain('Hello Sona Roy,');
      expect(est).toContain('💰 *Estimated Cost:* ₹4,500.00');
      expect(est).toContain('📝 *Details:* Display replacement');

      const approved = buildWhatsAppMessage(WhatsAppEventType.JOB_APPROVED, {
        customerName: 'sona roy',
        jobCode: 'DS-2026-0120',
        device: 'iPhone 13',
        approvedAmount: 4500,
      });
      expect(approved).toContain('approving the repair estimate');
      expect(approved).toContain('💰 *Approved Amount:* ₹4,500.00');
    });

    it('builds JOB_IN_PROGRESS and JOB_WAITING_MATERIALS without empty parentheses', () => {
      const inProg = buildWhatsAppMessage(WhatsAppEventType.JOB_IN_PROGRESS, {
        customerName: 'kiran',
        jobCode: 'DS-2026-0119',
        device: null,
      });
      expect(inProg).toContain('job *DS-2026-0119* is now *In Progress*.');
      expect(inProg).not.toContain('()');

      const waiting = buildWhatsAppMessage(WhatsAppEventType.JOB_WAITING_MATERIALS, {
        customerName: 'kiran',
        jobCode: 'DS-2026-0119',
        device: 'Desktop',
      });
      expect(waiting).toContain('job *DS-2026-0119* (Desktop):');
    });

    it('builds READY_FOR_PICKUP using shop config details (never RepairShop)', () => {
      const msg = buildWhatsAppMessage(WhatsAppEventType.READY_FOR_PICKUP, {
        customerName: 'neha paul',
        jobCode: 'DS-2026-0117',
        device: 'Laptop',
        grandTotal: 1250,
        balanceDue: 750,
      });

      expect(msg).toContain('Hello Neha Paul,');
      expect(msg).toContain('*READY FOR PICKUP*');
      expect(msg).toContain('💰 *Total Bill:* ₹1,250.00');
      expect(msg).toContain('⚠️ *Balance Due:* ₹750.00');
      expect(msg).toContain(SHOP_CONFIG.address);
      expect(msg).toContain(SHOP_CONFIG.workingHours);
      expect(msg).not.toContain('RepairShop');
    });

    it('builds INVOICE_READY identically across job invoices and direct sales', () => {
      const msg = buildWhatsAppMessage(WhatsAppEventType.INVOICE_READY, {
        customerName: 'rohit sen',
        invoiceCode: 'DS/2026-27/0066',
        jobCode: 'DS-2026-0110',
        invoiceDate: '2026-11-11T07:38:17.511804Z',
        subtotal: 500,
        taxAmount: 90,
        roundOff: 10,
        grandTotal: 600,
        amountPaid: 200,
        balanceDue: 400,
      });

      expect(msg).toContain('🧾 *Invoice No:* DS/2026-27/0066');
      expect(msg).toContain('📋 *Job Code:* DS-2026-0110');
      expect(msg).toContain('📅 *Date:* 11 Nov 2026');
      expect(msg).toContain('💵 *Subtotal:* ₹500.00');
      expect(msg).toContain('🏛️ *Tax / GST:* ₹90.00');
      expect(msg).toContain('⚖️ *Round Off:* +₹10.00');
      expect(msg).toContain('💰 *Grand Total:* ₹600.00');
      expect(msg).toContain('✅ *Amount Paid:* ₹200.00');
      expect(msg).toContain('⚠️ *Balance Due:* ₹400.00');
      expect(msg).toContain(`For queries, call ${SHOP_CONFIG.phone}.`);
      expect(msg).toContain(`Thank you, ${SHOP_CONFIG.name}`);
    });

    it('builds REVIEW_REQUEST, SALE_CREATED, DEVICE_DELIVERED, PAYMENT_PENDING, and PAYMENT_RECEIVED', () => {
      const review = buildWhatsAppMessage(WhatsAppEventType.REVIEW_REQUEST, {
        customerName: 'anita',
        jobCode: 'DS-2026-0105',
      });
      expect(review).toContain(SHOP_CONFIG.defaultReviewUrl);

      const sale = buildWhatsAppMessage(WhatsAppEventType.SALE_CREATED, {
        customerName: 'anita',
        saleCode: 'DS/2026-27/0071',
        grandTotal: 1500,
        paymentMode: 'UPI',
      });
      expect(sale).toContain('🧾 *Sale Invoice:* DS/2026-27/0071');
      expect(sale).toContain('💳 *Payment Mode:* UPI');

      const delivered = buildWhatsAppMessage(WhatsAppEventType.DEVICE_DELIVERED, {
        customerName: 'anita',
        jobCode: 'DS-2026-0105',
        deliveredAt: '2026-11-29T10:00:00Z',
      });
      expect(delivered).toContain('*Delivered*');
      expect(delivered).toContain('📅 *Delivered On:* 29 Nov 2026');

      const pending = buildWhatsAppMessage(WhatsAppEventType.PAYMENT_PENDING, {
        customerName: 'bikash das',
        reference: 'DS/2026-27/0066',
        totalAmount: 1500,
        balanceDue: 500,
        dueDate: '2026-12-05T10:00:00Z',
      });
      expect(pending).toContain('📋 *Reference:* DS/2026-27/0066');
      expect(pending).toContain('💰 *Total Bill:* ₹1,500.00');
      expect(pending).toContain('⚠️ *Balance Due:* *₹500.00*');
      expect(pending).toContain('📅 *Due Date:* 05 Dec 2026');

      const received = buildWhatsAppMessage(WhatsAppEventType.PAYMENT_RECEIVED, {
        customerName: 'bikash das',
        reference: 'DS/2026-27/0066',
        amountPaid: 500,
        paymentMethod: 'Cash',
        balanceDue: 0,
        paymentDate: '2026-11-29T10:00:00Z',
      });
      expect(received).toContain('✅ *Amount Received:* ₹500.00');
      expect(received).toContain('⚠️ *Balance Due:* ₹0.00');

      const reminderInput = {
        customerName: 'bikash das',
        customerContact: '9876543210',
        reference: 'DS/2026-27/0066',
        totalAmount: 1500,
        balanceDue: 500,
        invoiceId: 'inv-uuid-1',
        jobId: 'job-uuid-1',
      };
      const req = buildPendingPaymentReminderRequest(reminderInput);
      expect(req).toEqual({
        action: 'SEND_PENDING_REMINDER',
        phone: '9876543210',
        customerName: 'bikash das',
        reference: 'DS/2026-27/0066',
        totalAmount: 1500,
        balanceDue: 500,
        dueDate: null,
        invoiceId: 'inv-uuid-1',
        jobId: 'job-uuid-1',
        saleId: undefined,
      });
      expect(buildWhatsAppMessage(WhatsAppEventType.PAYMENT_PENDING, buildPendingPaymentReminderPayload(reminderInput)))
        .toContain('⚠️ *Balance Due:* *₹500.00*');

      const pinMsg = buildWhatsAppMessage(WhatsAppEventType.ONSITE_COMPLETION_PIN, {
        customerName: 'bikash das',
        jobCode: 'JOB-2026-0099',
        device: 'Dell XPS',
        pin: '482910',
        expiresInMinutes: 30,
      });
      expect(pinMsg).toContain('🔐 *Completion PIN:* *482910*');
      expect(pinMsg).toContain('🔢 *Job ID:* JOB-2026-0099');
      expect(pinMsg).toContain('⏳ *Valid For:* 30 minutes');

      const fbCompleted = buildWhatsAppMessage(WhatsAppEventType.FEEDBACK_COMPLETED, {
        customerName: 'Rahul\nhttps://evil.com',
        jobCode: 'DS-2026-0111',
        feedbackLink: 'https://internalmanagement.digitalsolution.cc/feedback/tok123',
        googleReviewLink: 'https://g.page/r/custom/review',
      });
      expect(fbCompleted).toContain('Hi Rahul 👋');
      expect(fbCompleted).not.toContain('evil.com');
      expect(fbCompleted).toContain('successfully completed');
      expect(fbCompleted).toContain('⭐ Rate your technician and repair experience: https://internalmanagement.digitalsolution.cc/feedback/tok123');
      expect(fbCompleted).toContain('You can also leave us a Google review: https://g.page/r/custom/review');

      const fbNotRepairable = buildWhatsAppMessage(WhatsAppEventType.FEEDBACK_NOT_REPAIRABLE, {
        customerName: 'Sita',
        jobCode: 'DS-2026-0112',
        feedbackLink: 'https://internalmanagement.digitalsolution.cc/feedback/tok456',
      });
      expect(fbNotRepairable).toContain('could not be repaired');
      expect(fbNotRepairable).not.toContain('successfully completed');
      expect(fbNotRepairable).toContain('⭐ Rate your technician and repair experience: https://internalmanagement.digitalsolution.cc/feedback/tok456');
    });

    it('respects custom shop overrides rather than hardcoding shop fields', () => {
      const custom = buildWhatsAppMessage(WhatsAppEventType.READY_FOR_PICKUP, {
        customerName: 'Test',
        jobCode: 'JOB-1',
        shop: {
          name: 'Acme Repairs',
          phone: '9999900000',
          address: 'Main St',
          workingHours: '9 AM – 6 PM',
        },
      });
      expect(custom).toContain('*Acme Repairs* (Main St)');
      expect(custom).toContain('9 AM – 6 PM');
      expect(custom).toContain('For queries, call 9999900000.');
      expect(custom).toContain('Thank you, Acme Repairs');
      expect(custom).not.toContain('Digital Solution');
    });
  });

  describe('Single-Source-of-Truth Parity Across Mirrors', () => {
    it('keeps RepairShopApp and Supabase Edge Functions _shared identical to packages/shared', () => {
      const repoRoot = findRepoRoot(__dirname);
      const sharedShop = fs.readFileSync(path.join(repoRoot, 'packages/shared/src/shopConfig.ts'), 'utf8');
      const mobileShop = fs.readFileSync(path.join(repoRoot, 'RepairShopApp/src/lib/shared/src/shopConfig.ts'), 'utf8');
      const edgeShop = fs.readFileSync(path.join(repoRoot, 'supabase/functions/_shared/shopConfig.ts'), 'utf8');

      expect(mobileShop).toBe(sharedShop);
      expect(edgeShop).toBe(sharedShop);

      const sharedTpl = fs.readFileSync(path.join(repoRoot, 'packages/shared/src/whatsappTemplates.ts'), 'utf8');
      const mobileTpl = fs.readFileSync(path.join(repoRoot, 'RepairShopApp/src/lib/shared/src/whatsappTemplates.ts'), 'utf8');
      const edgeTpl = fs
        .readFileSync(path.join(repoRoot, 'supabase/functions/_shared/whatsappTemplates.ts'), 'utf8')
        .replace("from './shopConfig.ts'", "from './shopConfig'");

      expect(mobileTpl).toBe(sharedTpl);
      expect(edgeTpl).toBe(sharedTpl);
    });
  });
});
