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
});
