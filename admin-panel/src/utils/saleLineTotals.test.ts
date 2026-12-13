import { computeSaleLineTotals } from "./saleLineTotals";

describe("computeSaleLineTotals", () => {
  it("computes exclusive GST totals accurately", () => {
    const res = computeSaleLineTotals({
      quantity: 2,
      rate_input: "500",
      tax_percent: 18,
      tax_mode: "exclusive",
    });

    expect(res.subtotal).toBe(1000);
    expect(res.taxAmount).toBe(180);
    expect(res.lineTotal).toBe(1180);
  });

  it("computes inclusive GST back-calculation accurately", () => {
    const res = computeSaleLineTotals({
      quantity: 1,
      rate_input: "1180",
      tax_percent: 18,
      tax_mode: "inclusive",
    });

    expect(res.lineTotal).toBe(1180);
    expect(res.subtotal).toBe(1000);
    expect(res.taxAmount).toBe(180);
  });

  it("handles zero-tax lines cleanly", () => {
    const res = computeSaleLineTotals({
      quantity: 3,
      rate_input: "250",
      tax_percent: 0,
      tax_mode: "inclusive",
    });

    expect(res.subtotal).toBe(750);
    expect(res.taxAmount).toBe(0);
    expect(res.lineTotal).toBe(750);
  });

  it("preserves empty quantity_input and explicit 0% tax_percent_input drafts", () => {
    const emptyQtyRes = computeSaleLineTotals({
      quantity: 0,
      quantity_input: "",
      rate_input: "500",
      tax_percent: 0,
      tax_percent_input: "0",
      tax_mode: "exclusive",
    });

    expect(emptyQtyRes.qty).toBe(0);
    expect(emptyQtyRes.taxRate).toBe(0);
    expect(emptyQtyRes.lineTotal).toBe(0);

    const zeroTaxRes = computeSaleLineTotals({
      quantity: 2,
      quantity_input: "2",
      rate_input: "250",
      tax_percent: 0,
      tax_percent_input: "0",
      tax_mode: "exclusive",
    });

    expect(zeroTaxRes.taxRate).toBe(0);
    expect(zeroTaxRes.taxAmount).toBe(0);
    expect(zeroTaxRes.lineTotal).toBe(500);
  });
});
