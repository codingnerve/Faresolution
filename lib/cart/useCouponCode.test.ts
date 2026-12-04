/** The coupon applied in this browser, shared by the cart and the checkout. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INVALID_COUPON_MESSAGE } from "./coupon";
import { applyCouponCode, clearAppliedCoupon, COUPON_STORAGE_KEY, readAppliedCoupon } from "./useCouponCode";

function fakeStorage() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

let storage: ReturnType<typeof fakeStorage>;
beforeEach(() => {
  storage = fakeStorage();
  vi.stubGlobal("localStorage", storage);
  clearAppliedCoupon();
});
afterEach(() => vi.unstubAllGlobals());

describe("applied coupon", () => {
  it("is none until a code is applied", () => {
    expect(readAppliedCoupon()).toBeNull();
  });

  it("is remembered in browser storage in its canonical spelling", () => {
    expect(applyCouponCode("  demo10 ")).toEqual({ appliedCode: "DEMO10", error: null });
    expect(readAppliedCoupon()).toBe("DEMO10");
    expect(storage.values.get(COUPON_STORAGE_KEY)).toContain("DEMO10");
  });

  it("is dropped when a wrong code is applied over it, with the error", () => {
    applyCouponCode("DEMO10");
    expect(applyCouponCode("SAVE50")).toEqual({ appliedCode: null, error: INVALID_COUPON_MESSAGE });
    expect(readAppliedCoupon()).toBeNull();
  });

  it("is removed by applying a blank field, and by clearing", () => {
    applyCouponCode("DEMO10");
    expect(applyCouponCode(" ")).toEqual({ appliedCode: null, error: null });
    expect(readAppliedCoupon()).toBeNull();
    applyCouponCode("DEMO10");
    clearAppliedCoupon();
    expect(readAppliedCoupon()).toBeNull();
  });

  it("ignores a stored value that is not a known code", () => {
    for (const raw of ['["SAVE50"]', '"DEMO10"', "[10]", "not json"]) {
      storage.values.set(COUPON_STORAGE_KEY, raw);
      expect(readAppliedCoupon(), raw).toBeNull();
    }
  });

  it("still applies for this visit when storage is blocked", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
    });
    applyCouponCode("DEMO10");
    expect(readAppliedCoupon()).toBe("DEMO10");
  });
});
