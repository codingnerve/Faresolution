import { describe, expect, it } from "vitest";
import type { Product } from "@/lib/data/types";
import {
  computeOrderTotals,
  demoUnitPriceCents,
  DEMO_FALLBACK_PRICE_CENTS,
  DEMO_TAX_RATE,
  isSamplePrice,
  sampleUnitPriceCents,
} from "./pricing";

/** A product stub carrying only the starting price the pricing math reads. */
function productPricedAt(startingPrice: string | null): Pick<Product, "pricing"> {
  return { pricing: { model: null, freePlan: null, freeTrial: null, startingPrice, note: null, plans: [] } };
}

describe("demoUnitPriceCents", () => {
  it("parses a plain monthly seat price", () => {
    expect(demoUnitPriceCents(productPricedAt("$20/seat/mo"))).toBe(2000);
  });
  it("parses a price with cents", () => {
    expect(demoUnitPriceCents(productPricedAt("$10.99/user/mo"))).toBe(1099);
  });
  it("falls back to the flat demo price when there is no parseable amount", () => {
    expect(demoUnitPriceCents(productPricedAt(null))).toBe(DEMO_FALLBACK_PRICE_CENTS);
    expect(demoUnitPriceCents(productPricedAt("Free"))).toBe(0);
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

describe("isSamplePrice", () => {
  it("is false where the checkout's amount is the published one: free, or in dollars", () => {
    for (const price of ["Free", "$0/mo", "$15/user/mo", "From $1,200/yr", "$0.10/resource/mo"]) {
      expect(isSamplePrice(productPricedAt(price)), price).toBe(false);
      expect(sampleUnitPriceCents(productPricedAt(price)), price).toBeNull();
    }
  });

  it("is true for the fallback, and for an amount published only in another currency", () => {
    for (const price of [null, "", "Usage-based", "Contact sales", "€20/mo", "£9/mo", "₹499/mo"]) {
      expect(isSamplePrice(productPricedAt(price)), String(price)).toBe(true);
    }
    expect(sampleUnitPriceCents(productPricedAt(null))).toBe(DEMO_FALLBACK_PRICE_CENTS);
    expect(sampleUnitPriceCents(productPricedAt("€20/mo"))).toBe(2000);
  });
});
