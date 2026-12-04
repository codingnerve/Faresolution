import { describe, expect, it } from "vitest";
import { MAX_ITEM_QUANTITY } from "@/lib/orders/pricing";
import { clampQuantity, MIN_QUANTITY, parseQuantityDraft } from "./quantity";

describe("clampQuantity", () => {
  it("keeps a quantity in range", () => {
    expect(clampQuantity(3)).toBe(3);
  });
  it("clamps to the minimum and to MAX_ITEM_QUANTITY", () => {
    expect(clampQuantity(0)).toBe(MIN_QUANTITY);
    expect(clampQuantity(-4)).toBe(MIN_QUANTITY);
    expect(clampQuantity(300)).toBe(MAX_ITEM_QUANTITY);
  });
  it("rounds decimals and treats a non-number as the minimum", () => {
    expect(clampQuantity(2.6)).toBe(3);
    expect(clampQuantity(Number.NaN)).toBe(MIN_QUANTITY);
  });
});

describe("parseQuantityDraft", () => {
  it("has no quantity while the field is empty, so it can be cleared and retyped", () => {
    expect(parseQuantityDraft("")).toBeNull();
    expect(parseQuantityDraft("  ")).toBeNull();
  });
  it("has no quantity for text that is not a number", () => {
    expect(parseQuantityDraft("abc")).toBeNull();
  });
  it("reads a typed number", () => {
    expect(parseQuantityDraft("3")).toBe(3);
  });
  it("clamps an out-of-range number", () => {
    expect(parseQuantityDraft("0")).toBe(MIN_QUANTITY);
    expect(parseQuantityDraft("45")).toBe(MAX_ITEM_QUANTITY);
  });
});
