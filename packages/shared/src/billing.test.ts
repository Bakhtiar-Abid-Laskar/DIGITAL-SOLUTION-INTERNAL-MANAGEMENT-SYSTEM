import { 
  calculateTaxAmount, 
  calculatePartsTotal, 
  calculateGrandTotal,
  validatePaymentAmount,
  validateDiscount,
  derivePaymentStatus,
  calculateItemizedSubtotal,
  calculateItemizedTaxAmount,
  calculateItemizedGrandTotal,
  calculateBillingTotals,
  roundToNearestRupee,
  formatSignedCurrency,
  computePreGstDiscountAmount,
  allocatePreGstDiscount,
  roundMoney,
  forwardCalcLine,
  reverseCalcLineFromTotal,
  recalcBill,
  reverseCalcBillFromGrandTotal,
  amountToWordsIndian,
  formatInvoiceCode,
  generateLegacyInvoiceCode,
  generateNewInvoiceCode,
  getFinancialYear,
  getInvoiceSearchPatterns,
  sanitizeInvoiceFilename,
  formatDateKolkata,
  formatInvoiceSerial,
  generateMoneyReceiptHtml,
  generateCustomerStatementHtml,
} from './billing';


describe('Billing Calculation Engine (@repairshop/shared/billing.ts)', () => {
  describe('calculateGrandTotal (Pre-GST Discount & Re 1 Round-Off)', () => {
    it('applies discount BEFORE GST and rounds to nearest Re 1', () => {
      // parts = 500, labour = 300 (subtotal = 800), discount = 50 -> net 750 @ 18% = 885
      const result = calculateGrandTotal(500, 300, 18, 50);
      expect(result).toBe(885);

      // percent discount: 10% of 800 = 80 -> net 720 @ 18% = 849.60 -> rounded to 850
      expect(calculateGrandTotal(500, 300, 18, 10, 'percent')).toBe(850);
    });

    it('handles zero tax and zero discount correctly', () => {
      const result = calculateGrandTotal(450, 150, 0, 0);
      expect(result).toBe(600);
    });

    it('prevents negative totals when discount exceeds gross total', () => {
      const result = calculateGrandTotal(100, 50, 0, 500);
      expect(result).toBe(0);
    });

    it('handles zero labour charge (parts-only sale)', () => {
      // parts = 1000, labour = 0, discount = 100 -> net 900 @ 18% = 1062
      const result = calculateGrandTotal(1000, 0, 18, 100);
      expect(result).toBe(1062);
    });

    it('handles zero parts (labour-only repair)', () => {
      // parts = 0, labour = 400, tax = 18%, discount = 0 -> 472
      const result = calculateGrandTotal(0, 400, 18, 0);
      expect(result).toBe(472);
    });

    it('rounds paise to nearest Re 1 consistently', () => {
      // parts = 33.33, labour = 66.66, tax = 5%, discount = 0 -> 99.99 * 1.05 = 104.99 -> 105
      const result = calculateGrandTotal(33.33, 66.66, 5, 0);
      expect(result).toBe(105);
    });

    it('handles string numeric inputs gracefully if passed by form inputs', () => {
      const result = calculateGrandTotal('500' as any, '300' as any, '18' as any, '50' as any);
      expect(result).toBe(885);
    });
  });

  describe('roundToNearestRupee & formatSignedCurrency (#9)', () => {
    it('rounds paise-only to nearest Re 1 and reports signed round-off between -0.50 and +0.50', () => {
      // Owner spec example: 22,679.60 -> 22,680.00 (+0.40)
      const r1 = roundToNearestRupee(22679.6);
      expect(r1.grandTotal).toBe(22680);
      expect(r1.roundOff).toBe(0.4);

      const r2 = roundToNearestRupee(100.25);
      expect(r2.grandTotal).toBe(100);
      expect(r2.roundOff).toBe(-0.25);

      // Half (.50) rounds up (+0.50) matching PostgreSQL round(numeric, 0)
      const r3 = roundToNearestRupee(100.5);
      expect(r3.grandTotal).toBe(101);
      expect(r3.roundOff).toBe(0.5);
    });

    it('formats signed round-off with leading +/- before Rupee symbol (never ₹-0.25)', () => {
      expect(formatSignedCurrency(0.4)).toBe('+₹0.40');
      expect(formatSignedCurrency(-0.25)).toBe('-₹0.25');
      expect(formatSignedCurrency(0)).toBe('₹0.00');
    });

    it('allocates pre-GST discount proportionally with penny reconciliation', () => {
      const allocs = allocatePreGstDiscount([333, 333, 334], 100);
      expect(allocs).toEqual([33.3, 33.3, 33.4]);
      expect(allocs.reduce((a, b) => a + b, 0)).toBe(100);

      const oddAllocs = allocatePreGstDiscount([100, 100, 100], 10);
      expect(oddAllocs.reduce((a, b) => Math.round((a + b) * 100) / 100, 0)).toBe(10);
      expect(oddAllocs).toEqual([3.33, 3.33, 3.34]);
      expect(computePreGstDiscountAmount(1000, 10, 'percent')).toBe(100);
    });
  });

  describe('calculateTaxAmount', () => {
    it('calculates exact tax amount on taxable parts + labour subtotal', () => {
      // parts = 600, labour = 400 (subtotal = 1000), tax = 18% -> 180
      expect(calculateTaxAmount(600, 400, 18)).toBe(180);
    });

    it('returns 0 when tax rate is 0', () => {
      expect(calculateTaxAmount(300, 200, 0)).toBe(0);
    });
  });

  describe('calculatePartsTotal', () => {
    it('sums up all job material total costs', () => {
      const materials = [
        { total_cost: 250, quantity: 1, unit_cost: 250 },
        { total_cost: 450, quantity: 3, unit_cost: 150 },
        { total_cost: 100, quantity: 2, unit_cost: 50 },
      ];
      expect(calculatePartsTotal(materials as any)).toBe(800);
    });

    it('returns 0 for empty materials array', () => {
      expect(calculatePartsTotal([])).toBe(0);
    });
  });

  describe('validatePaymentAmount', () => {
    it('accepts exact full payment', () => {
      const res = validatePaymentAmount(894, 894);
      expect(res.isValid).toBe(true);
      expect(res.error).toBeUndefined();
    });

    it('accepts partial payment less than grand total', () => {
      const res = validatePaymentAmount(500, 894);
      expect(res.isValid).toBe(true);
      expect(res.error).toBeUndefined();
    });

    it('accepts zero payment', () => {
      const res = validatePaymentAmount(0, 894);
      expect(res.isValid).toBe(true);
    });

    it('rejects payment amount exceeding grand total', () => {
      const res = validatePaymentAmount(900, 894);
      expect(res.isValid).toBe(false);
      expect(res.error).toContain('cannot exceed');
    });

    it('rejects negative payment amount', () => {
      const res = validatePaymentAmount(-50, 894);
      expect(res.isValid).toBe(false);
      expect(res.error).toContain('cannot be negative');
    });
  });

  describe('derivePaymentStatus', () => {
    it('returns paid when fully paid', () => {
      expect(derivePaymentStatus(1000, 1000)).toBe('paid');
    });

    it('returns paid when overpaid', () => {
      expect(derivePaymentStatus(1200, 1000)).toBe('paid');
    });

    it('returns partial when partially paid', () => {
      expect(derivePaymentStatus(500, 1000)).toBe('partial');
    });

    it('returns unpaid when unpaid', () => {
      expect(derivePaymentStatus(0, 1000)).toBe('unpaid');
    });

    it('handles zero total edge case', () => {
      expect(derivePaymentStatus(0, 0)).toBe('paid');
    });
  });

  describe('Itemized Bill Calculations (Per-Line Tax)', () => {
    const sampleItems = [
      { quantity: 2, unit_price: 500, tax_percent: 18 },  // sub: 1000, tax: 180
      { quantity: 1, unit_price: 300, tax_percent: 12 },  // sub: 300, tax: 36
      { quantity: 1, unit_price: 200, tax_percent: 0 },   // sub: 200, tax: 0
    ];

    it('calculates true pre-tax subtotal from per-line prices', () => {
      expect(calculateItemizedSubtotal(sampleItems)).toBe(1500);
    });

    it('calculates true sum of per-line independent tax amounts', () => {
      // Line 1: 1000 * 18% = 180
      // Line 2: 300 * 12% = 36
      // Line 3: 200 * 0% = 0
      // Total tax = 216
      expect(calculateItemizedTaxAmount(sampleItems)).toBe(216);
    });

    it('calculates grand total without adjustments or discount', () => {
      // 1500 + 216 = 1716
      expect(calculateItemizedGrandTotal(sampleItems)).toBe(1716);
    });

    it('handles empty items array gracefully', () => {
      expect(calculateItemizedSubtotal([])).toBe(0);
      expect(calculateItemizedTaxAmount([])).toBe(0);
      expect(calculateItemizedGrandTotal([])).toBe(0);
    });

    it('calculates grand total with pre-GST discount applied proportionally', () => {
      // subtotal 1500, flat discount 200 -> net 1300; proportionally reduced taxes + Re 1 round-off
      const res = calculateBillingTotals({ items: sampleItems, discount: 200 });
      expect(roundMoney(res.subtotal - res.discount + res.taxAmount + res.roundOff)).toBe(res.grandTotal);
      expect(calculateItemizedGrandTotal(sampleItems, 200)).toBe(res.grandTotal);
    });
  });

  describe('Unified calculateBillingTotals (Web & Mobile Parity Tests)', () => {
    // Case 1: Zero discount
    it('Case 1: correctly calculates totals with zero discount', () => {
      const res = calculateBillingTotals({
        partsTotal: 500,
        labourCharge: 300,
        taxPercent: 18,
        discount: 0,
      });
      expect(res.subtotal).toBe(800);
      expect(res.taxAmount).toBe(144);
      expect(res.discount).toBe(0);
      expect(res.grandTotal).toBe(944);
    });

    // Case 2: Pre-GST discount (500 + 300 - 50) @ 18% = 885
    it('Case 2: applies pre-GST flat discount before 18% GST (800 - 50 @ 18% = 885)', () => {
      const res = calculateBillingTotals({
        partsTotal: 500,
        labourCharge: 300,
        taxPercent: 18,
        discount: 50,
      });
      expect(res.subtotal).toBe(800);
      expect(res.discount).toBe(50);
      expect(res.taxAmount).toBe(135);
      expect(res.roundOff).toBe(0);
      expect(res.grandTotal).toBe(885);
    });

    // Case 3: Discount clamped to subtotal
    it('Case 3: clamps discount to subtotal so grand total is 0 when discount >= subtotal', () => {
      const res = calculateBillingTotals({
        partsTotal: 200,
        labourCharge: 100,
        taxPercent: 18,
        discount: 1000,
      });
      expect(res.subtotal).toBe(300);
      expect(res.discount).toBe(300);
      expect(res.taxAmount).toBe(0);
      expect(res.grandTotal).toBe(0);
    });

    // Case 4: Itemized bill with percent pre-GST discount and mixed tax rates
    it('Case 4: computes itemized bill with percent pre-GST discount and mixed tax rates', () => {
      const res = calculateBillingTotals({
        items: [
          { quantity: 1, unit_price: 1000, tax_percent: 18 },
          { quantity: 2, unit_price: 250, tax_percent: 12 },
        ],
        discount: 10,
        discountType: 'percent',
      });
      // subtotal 1500, 10% = 150 (100 off line 1, 50 off line 2) -> net taxes: 900*0.18=162 + 450*0.12=54 = 216
      expect(res.subtotal).toBe(1500);
      expect(res.discount).toBe(150);
      expect(res.taxAmount).toBe(216);
      expect(res.roundOff).toBe(0);
      expect(res.grandTotal).toBe(1566);
    });

    // Case 5: Paise-only rounding to nearest Re 1
    it('Case 5: rounds paise to nearest Re 1 consistently (22679.60 -> 22680.00, +0.40)', () => {
      const res = calculateBillingTotals({
        items: [{ quantity: 1, unit_price: 19220, tax_percent: 18 }],
      });
      // 19220 * 1.18 = 22679.60 -> grandTotal 22680, roundOff +0.40
      expect(res.subtotal).toBe(19220);
      expect(res.taxAmount).toBe(3459.6);
      expect(res.exactTotal).toBe(22679.6);
      expect(res.roundOff).toBe(0.4);
      expect(res.grandTotal).toBe(22680);
    });
  });

  describe('Bidirectional Calculations (Line Total ↔ Rate ↔ Grand Total)', () => {
    describe('forwardCalcLine', () => {
      it('calculates subtotal, taxAmount, and lineTotal for standard line', () => {
        // qty: 2, rate: 500, taxPct: 18 -> subtotal: 1000, tax: 180, lineTotal: 1180
        const res = forwardCalcLine({ id: '1', qty: 2, rate: 500, taxPct: 18 });
        expect(res.subtotal).toBe(1000);
        expect(res.taxAmount).toBe(180);
        expect(res.lineTotal).toBe(1180);
      });

      it('handles zero tax rate correctly', () => {
        const res = forwardCalcLine({ id: '2', qty: 3, rate: 250, taxPct: 0 });
        expect(res.subtotal).toBe(750);
        expect(res.taxAmount).toBe(0);
        expect(res.lineTotal).toBe(750);
      });

      it('handles fractional quantity correctly (e.g. 1.5 hrs labor)', () => {
        const res = forwardCalcLine({ id: '3', qty: 1.5, rate: 400, taxPct: 18 });
        expect(res.subtotal).toBe(600);
        expect(res.taxAmount).toBe(108);
        expect(res.lineTotal).toBe(708);
      });
    });

    describe('reverseCalcLineFromTotal', () => {
      it('reverses selling price and tax amount accurately from line total', () => {
        // qty: 1, taxPct: 18%, target lineTotal: 118
        // expected: rate = 118 / 1.18 = 100, subtotal: 100, tax: 18, lineTotal: 118
        const res = reverseCalcLineFromTotal({ id: '1', qty: 1, rate: 0, taxPct: 18 }, 118);
        expect(res.rate).toBe(100);
        expect(res.subtotal).toBe(100);
        expect(res.taxAmount).toBe(18);
        expect(res.lineTotal).toBe(118);
      });

      it('rounds rate to 2 decimal places and ensures subtotal + taxAmount === lineTotal', () => {
        // qty: 1, taxPct: 18%, target lineTotal: 150
        // rate = 150 / 1.18 = 127.1186 -> rounded 127.12
        // subtotal = 127.12, taxAmount = 150 - 127.12 = 22.88, lineTotal = 150
        const res = reverseCalcLineFromTotal({ id: '1', qty: 1, rate: 0, taxPct: 18 }, 150);
        expect(res.rate).toBe(127.12);
        expect(res.subtotal).toBe(127.12);
        expect(res.taxAmount).toBe(22.88);
        expect(res.lineTotal).toBe(150);
        expect(res.subtotal + res.taxAmount).toBe(150);
      });

      it('works for zero tax items (rate = lineTotal / qty)', () => {
        const res = reverseCalcLineFromTotal({ id: '2', qty: 2, rate: 0, taxPct: 0 }, 500);
        expect(res.rate).toBe(250);
        expect(res.subtotal).toBe(500);
        expect(res.taxAmount).toBe(0);
        expect(res.lineTotal).toBe(500);
      });

      it('works for decimal quantities (e.g. 1.5 qty with 18% tax)', () => {
        // lineTotal: 354, qty: 1.5, taxPct: 18
        // rate = 354 / (1.5 * 1.18) = 354 / 1.77 = 200
        const res = reverseCalcLineFromTotal({ id: '3', qty: 1.5, rate: 0, taxPct: 18 }, 354);
        expect(res.rate).toBe(200);
        expect(res.subtotal).toBe(300);
        expect(res.taxAmount).toBe(54);
        expect(res.lineTotal).toBe(354);
      });

      it('clamps negative or invalid target line totals to 0', () => {
        const res = reverseCalcLineFromTotal({ id: '4', qty: 1, rate: 100, taxPct: 18 }, -50);
        expect(res.rate).toBe(0);
        expect(res.subtotal).toBe(0);
        expect(res.taxAmount).toBe(0);
        expect(res.lineTotal).toBe(0);
      });
    });

    describe('recalcBill', () => {
      const items = [
        { id: '1', qty: 1, rate: 1000, taxPct: 18 }, // sub: 1000, tax: 180, total: 1180
        { id: '2', qty: 2, rate: 200, taxPct: 12 },  // sub: 400, tax: 48, total: 448
      ];

      it('splits tax into CGST and SGST for intra_state regime', () => {
        const bill = recalcBill(items, 'intra_state');
        expect(bill.billSubtotal).toBe(1400);
        expect(bill.billTax).toBe(228);
        expect(bill.cgst).toBe(114);
        expect(bill.sgst).toBe(114);
        expect(bill.igst).toBe(0);
        expect(bill.grandTotal).toBe(1628);
      });

      it('places all tax into IGST for inter_state regime', () => {
        const bill = recalcBill(items, 'inter_state');
        expect(bill.billSubtotal).toBe(1400);
        expect(bill.billTax).toBe(228);
        expect(bill.cgst).toBe(0);
        expect(bill.sgst).toBe(0);
        expect(bill.igst).toBe(228);
        expect(bill.grandTotal).toBe(1628);
      });

      it('handles odd tax amounts cleanly without losing a paisa (e.g. ₹0.05 split)', () => {
        const oddItem = [{ id: '1', qty: 1, rate: 0.28, taxPct: 18 }]; // sub: 0.28, tax: 0.05, total: 0.33
        const bill = recalcBill(oddItem, 'intra_state');
        expect(bill.billTax).toBe(0.05);
        expect(bill.cgst + bill.sgst).toBe(0.05);
      });
    });

    describe('reverseCalcBillFromGrandTotal', () => {
      it('returns empty result when there are 0 line items', () => {
        const res = reverseCalcBillFromGrandTotal([], 500);
        expect(res.items.length).toBe(0);
        expect(res.grandTotal).toBe(0);
      });

      it('produces identical result as reverseCalcLineFromTotal when there is 1 line item', () => {
        const items = [{ id: '1', qty: 1, rate: 100, taxPct: 18 }];
        const fromGrand = reverseCalcBillFromGrandTotal(items, 150);
        const fromLine = reverseCalcLineFromTotal(items[0], 150);

        expect(fromGrand.grandTotal).toBe(150);
        expect(fromGrand.items[0].rate).toBe(fromLine.rate);
        expect(fromGrand.items[0].subtotal).toBe(fromLine.subtotal);
        expect(fromGrand.items[0].taxAmount).toBe(fromLine.taxAmount);
        expect(fromGrand.items[0].lineTotal).toBe(fromLine.lineTotal);
      });

      it('proportionally scales multi-item bills and reconciles exact grandTotal with silent reconciliation', () => {
        const items = [
          { id: '1', qty: 1, rate: 500, taxPct: 18 }, // old lineTotal: 590
          { id: '2', qty: 2, rate: 200, taxPct: 12 }, // old lineTotal: 448
        ];
        // old grandTotal = 1038
        // new target grandTotal = 1500
        const res = reverseCalcBillFromGrandTotal(items, 1500, 'intra_state');
        expect(res.grandTotal).toBe(1500);
        expect(res.billSubtotal + res.billTax).toBe(1500);
        expect(res.cgst + res.sgst).toBe(res.billTax);

        // Verify that rates scaled up proportionally
        expect(res.items[0].rate).toBeGreaterThan(500);
        expect(res.items[1].rate).toBeGreaterThan(200);

        // Verify each line item has subtotal + taxAmount === lineTotal
        res.items.forEach((it) => {
          expect(roundMoney(it.subtotal + it.taxAmount)).toBe(it.lineTotal);
        });
      });

      it('preserves each item individual tax percentage when scaling across multiple rates', () => {
        const items = [
          { id: '1', qty: 1, rate: 100, taxPct: 18 },
          { id: '2', qty: 1, rate: 100, taxPct: 12 },
          { id: '3', qty: 1, rate: 100, taxPct: 5 },
          { id: '4', qty: 1, rate: 100, taxPct: 0 },
        ];
        const res = reverseCalcBillFromGrandTotal(items, 800, 'inter_state');
        expect(res.grandTotal).toBe(800);
        expect(res.igst).toBe(res.billTax);

        expect(res.items[0].taxPct).toBe(18);
        expect(res.items[1].taxPct).toBe(12);
        expect(res.items[2].taxPct).toBe(5);
        expect(res.items[3].taxPct).toBe(0);
        expect(res.items[3].taxAmount).toBe(0); // 0 tax stays 0 tax
      });

      it('handles starting from an empty/zero bill when grand total is entered', () => {
        const items = [
          { id: '1', qty: 1, rate: 0, taxPct: 18 },
          { id: '2', qty: 1, rate: 0, taxPct: 18 },
        ];
        const res = reverseCalcBillFromGrandTotal(items, 500, 'intra_state');
        expect(res.grandTotal).toBe(500);
        expect(res.items[0].lineTotal + res.items[1].lineTotal).toBe(500);
      });

      it('handles odd division with zero paise discrepancy through silent reconciliation', () => {
        // ₹1000 across 3 items
        const items = [
          { id: '1', qty: 1, rate: 100, taxPct: 18 },
          { id: '2', qty: 1, rate: 100, taxPct: 18 },
          { id: '3', qty: 1, rate: 100, taxPct: 18 },
        ];
        const res = reverseCalcBillFromGrandTotal(items, 1000, 'intra_state');
        expect(res.grandTotal).toBe(1000);
        expect(res.billSubtotal + res.billTax).toBe(1000);
      });
    });
  });

  describe('validateDiscount (BIL-001)', () => {
    it('accepts zero discount', () => {
      const res = validateDiscount(0, 1000);
      expect(res.isValid).toBe(true);
      expect(res.error).toBeUndefined();
    });

    it('accepts valid partial discount', () => {
      const res = validateDiscount(250, 1000);
      expect(res.isValid).toBe(true);
      expect(res.error).toBeUndefined();
    });

    it('accepts discount equal to gross total (100% discount, grand total 0 allowed)', () => {
      const res = validateDiscount(1000, 1000);
      expect(res.isValid).toBe(true);
      expect(res.error).toBeUndefined();
    });

    it('rejects discount exceeding gross total (prevents negative invoice totals)', () => {
      const res = validateDiscount(1050, 1000);
      expect(res.isValid).toBe(false);
      expect(res.error).toContain('cannot exceed');
    });

    it('rejects negative discount amounts', () => {
      const res = validateDiscount(-50, 1000);
      expect(res.isValid).toBe(false);
      expect(res.error).toContain('cannot be negative');
    });

    it('handles floating point decimals cleanly with roundMoney', () => {
      const res = validateDiscount(99.99, 100);
      expect(res.isValid).toBe(true);

      const resExceed = validateDiscount(100.01, 100);
      expect(resExceed.isValid).toBe(false);
    });
  });

  describe('Phase 4 — Bill & Tax Invoice Generation Audit Suite', () => {
    it('verifies pre-GST billing formula ((500 + 300 - 50) @ 18% = 885.00)', () => {
      const grandTotal = calculateGrandTotal(500, 300, 18, 50);
      expect(grandTotal).toBe(885);

      const totals = calculateBillingTotals({
        partsTotal: 500,
        labourCharge: 300,
        taxPercent: 18,
        discount: 50,
      });
      expect(totals.subtotal).toBe(800);
      expect(totals.discount).toBe(50);
      expect(totals.taxAmount).toBe(135);
      expect(totals.roundOff).toBe(0);
      expect(totals.grandTotal).toBe(885);
    });

    it('verifies intra-state GST split into exact CGST and SGST down to the paisa', () => {
      const items = [
        { id: 'item-1', qty: 1, rate: 500, taxPct: 18 },
        { id: 'labour-1', qty: 1, rate: 300, taxPct: 18 },
      ];
      const result = recalcBill(items, 'intra_state');
      expect(result.billSubtotal).toBe(800);
      expect(result.billTax).toBe(144);
      expect(result.cgst).toBe(72);
      expect(result.sgst).toBe(72);
      expect(result.igst).toBe(0);
      expect(result.cgst + result.sgst).toBe(result.billTax);
      expect(result.grandTotal).toBe(944);
    });

    it('verifies odd-tax intra-state GST split preserves exact penny reconciliation', () => {
      // Rate 87.50 @ 18% = 15.75 tax -> CGST 7.88, SGST 7.87 -> total 15.75
      const items = [
        { id: 'odd-1', qty: 1, rate: 87.5, taxPct: 18 },
      ];
      const result = recalcBill(items, 'intra_state');
      expect(result.billTax).toBe(15.75);
      expect(result.cgst).toBe(7.88);
      expect(result.sgst).toBe(7.87);
      expect(result.cgst + result.sgst).toBe(15.75);
    });

    it('verifies inter-state GST assigns 100% tax to IGST with zero CGST/SGST', () => {
      const items = [
        { id: 'item-1', qty: 1, rate: 500, taxPct: 18 },
        { id: 'labour-1', qty: 1, rate: 300, taxPct: 18 },
      ];
      const result = recalcBill(items, 'inter_state');
      expect(result.billSubtotal).toBe(800);
      expect(result.billTax).toBe(144);
      expect(result.cgst).toBe(0);
      expect(result.sgst).toBe(0);
      expect(result.igst).toBe(144);
      expect(result.grandTotal).toBe(944);
    });

    it('converts amounts to Indian English currency words correctly', () => {
      expect(amountToWordsIndian(894)).toBe('Eight Hundred Ninety Four Rupees Only');
      expect(amountToWordsIndian(12500.5)).toBe('Twelve Thousand Five Hundred Rupees and Fifty Paise Only');
      expect(amountToWordsIndian(100000)).toBe('One Lakh Rupees Only');
      expect(amountToWordsIndian(10000000)).toBe('One Crore Rupees Only');
      expect(amountToWordsIndian(0)).toBe('Zero Rupees Only');
      expect(amountToWordsIndian(500)).toBe('Five Hundred Rupees Only');
    });

    it('formats sequential, gap-free legacy and new-format invoice codes', () => {
      expect(generateLegacyInvoiceCode(1, 2026)).toBe('INV-2026-0001');
      expect(generateLegacyInvoiceCode(42, 2026)).toBe('INV-2026-0042');
      expect(generateLegacyInvoiceCode(1234, 2026)).toBe('INV-2026-1234');

      expect(getFinancialYear('2026-04-01T00:00:00Z')).toBe('2026-27');
      expect(getFinancialYear('2026-03-31T18:29:00Z')).toBe('2025-26');
      // 2026-03-31 20:00 UTC is 2026-04-01 01:30 IST -> FY 2026-27
      expect(getFinancialYear('2026-03-31T20:00:00Z')).toBe('2026-27');
      expect(getFinancialYear('2027-03-15T10:00:00Z')).toBe('2026-27');

      expect(formatInvoiceCode('INV-2026-0066', '2026-11-11T07:38:17Z')).toBe('DS/2026-27/0066');
      expect(formatInvoiceCode('INV-2026-0066-R1', '2026-11-11T07:38:17Z')).toBe('DS/2026-27/0066-R1');
      expect(formatInvoiceCode('INV-2026-0010', '2026-02-15T10:00:00Z')).toBe('DS/2025-26/0010');
      expect(formatInvoiceCode('DS/2026-27/0071', '2026-11-29T10:00:00Z')).toBe('DS/2026-27/0071');
      expect(formatInvoiceCode('DS-2026-0117', '2026-11-29T10:00:00Z')).toBe('DS-2026-0117');

      expect(generateNewInvoiceCode(71, '2026-11-29T10:00:00Z')).toBe('DS/2026-27/0071');
      expect(getInvoiceSearchPatterns('DS/2026-27/0066')).toEqual(['%DS/2026-27/0066%', '%-0066%']);
      expect(sanitizeInvoiceFilename('DS/2026-27/0066')).toBe('DS-2026-27-0066');
    });

    it('formats dates strictly in Asia/Kolkata timezone regardless of host timezone', () => {
      // 2026-11-01 20:30:00 UTC is 2026-11-02 02:00:00 in Asia/Kolkata
      const formatted = formatDateKolkata('2026-11-01T20:30:00Z');
      expect(formatted).toBe('02/11/2026');
    });

    it('formats invoice item serial numbers and handles legacy null/empty values', () => {
      expect(formatInvoiceSerial('  CAB-99281  ')).toBe('CAB-99281');
      expect(formatInvoiceSerial('')).toBe('—');
      expect(formatInvoiceSerial(null)).toBe('—');
      expect(formatInvoiceSerial(undefined)).toBe('—');
      expect(formatInvoiceSerial('SN-1, SN-2')).toBe('SN-1, SN-2');
    });

    it('renders unified Money Receipt HTML with persisted receipt_code and balances', () => {
      const html = generateMoneyReceiptHtml({
        receiptCode: 'RCPT/2026-27/0016',
        invoiceCode: 'INV-2026-0059',
        customerName: 'Sabaz <Test>',
        customerContact: '9876543210',
        paymentAmount: 2900,
        paymentMethod: 'UPI',
        paymentReference: 'UTR12345',
        paymentNotes: '2nd installment',
        grandTotal: 5900,
        amountPaidBefore: 3000,
        balanceDueAfter: 0,
        paidAt: '2026-12-14T00:00:00Z',
      });
      expect(html).toContain('RCPT/2026-27/0016');
      expect(html).toContain('DS/2026-27/0059');
      expect(html).toContain('Sabaz &lt;Test&gt;');
      expect(html).toContain('UPI (UTR12345)');
      expect(html).toContain('2900.00');
      expect(html).toContain('3000.00');
      expect(html).toContain('0.00');
      expect(html).toContain('5900.00');
    });

    it('renders chronological A4 Customer Statement excluding cancelled/amended/draft and wallet (#2)', () => {
      const html = generateCustomerStatementHtml({
        customer: {
          name: 'Sabaz',
          phone: '9876543210',
          address: 'Silchar, Assam',
          gstin: '18AABCU9603R1ZM',
        },
        invoices: [
          { id: 'inv-1', invoice_code: 'INV-2026-0059', grand_total: 5900, status: 'paid', created_at: '2026-12-01T10:00:00Z', jobCode: 'DS-2026-0010' },
          { id: 'inv-2', invoice_code: 'INV-2026-0060', grand_total: 1200, status: 'cancelled', created_at: '2026-12-02T10:00:00Z' },
          { id: 'inv-3', invoice_code: 'INV-2026-0061', grand_total: 900, status: 'amended', created_at: '2026-12-03T10:00:00Z' },
          { id: 'inv-4', invoice_code: 'INV-2026-0062', grand_total: 500, status: 'draft', created_at: '2026-12-04T10:00:00Z' },
        ],
        payments: [
          { id: 'p-1', invoice_id: 'inv-1', amount: 3000, payment_method: 'UPI', receipt_code: 'RCPT/2026-27/0010', created_at: '2026-12-01T12:00:00Z' },
          { id: 'p-2', invoice_id: 'inv-1', amount: 2900, payment_method: 'Cash', receipt_code: 'RCPT/2026-27/0011', created_at: '2026-12-05T10:00:00Z' },
          { id: 'p-3', invoice_id: 'inv-2', amount: 1200, payment_method: 'Cash', receipt_code: 'RCPT/2026-27/0012', created_at: '2026-12-02T11:00:00Z' },
        ],
      });
      expect(html).toContain('DIGITAL SOLUTION');
      expect(html).toContain('DS/2026-27/0059');
      expect(html).toContain('RCPT/2026-27/0010');
      expect(html).toContain('RCPT/2026-27/0011');
      expect(html).toContain('5900.00');
      expect(html).not.toContain('0060');
      expect(html).not.toContain('0061');
      expect(html).not.toContain('0062');
      expect(html.toLowerCase()).not.toContain('wallet');
    });
  });

});



