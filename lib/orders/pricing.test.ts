import { describe, expect, it } from "vitest";
import { computeOrderTotals, demoUnitPriceCents, DEMO_COUPON_CODE, DEMO_FALLBACK_PRICE_CENTS, DEMO_TAX_RATE } from "./pricing";

describe("demoUnitPriceCents", () => {
  it("parses a plain monthly seat price", () => {
    expect(demoUnitPriceCents({ pricing: { startingPrice: "$20/seat/mo" } as any })).toBe(2000);
  });
  it("parses a price with cents", () => {
    expect(demoUnitPriceCents({ pricing: { startingPrice: "$10.99/user/mo" } as any })).toBe(1099);
  });
  it("falls back to the flat demo price when there is no parseable amount", () => {
    expect(demoUnitPriceCents({ pricing: { startingPrice: null } as any })).toBe(DEMO_FALLBACK_PRICE_CENTS);
    expect(demoUnitPriceCents({ pricing: { startingPrice: "Free" } as any })).toBe(0);
  });
});

describe("computeOrderTotals", () => {
  it("sums subtotal with no coupon and no discount", () => {
    const totals = computeOrderTotals([{ unitPriceCents: 1000, quantity: 2 }], null);
    expect(totals).toEqual({ subtotalCents: 2000, discountCents: 0, taxCents: 160, totalCents: 2160, couponApplied: false });
  });
  it("applies the demo coupon case-insensitively", () => {
    const totals = computeOrderTotals([{ unitPriceCents: 1000, quantity: 1 }], "demo10");
    expect(totals.couponApplied).toBe(true);
    expect(totals.discountCents).toBe(100);
  });
  it("ignores an unknown coupon code", () => {
    const totals = computeOrderTotals([{ unitPriceCents: 1000, quantity: 1 }], "NOPE");
    expect(totals.couponApplied).toBe(false);
    expect(totals.discountCents).toBe(0);
  });
  it("rounds tax to the nearest cent", () => {
    const totals = computeOrderTotals([{ unitPriceCents: 999, quantity: 1 }], null);
    expect(totals.taxCents).toBe(Math.round(999 * DEMO_TAX_RATE));
  });
});
