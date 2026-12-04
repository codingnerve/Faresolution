/** The cart page's live preview of a coupon code; the order action re-checks it server-side. */
import { describe, expect, it } from "vitest";
import { DEMO_COUPON_CODE } from "@/lib/orders/pricing";
import { checkCouponCode, INVALID_COUPON_MESSAGE } from "./coupon";

describe("checkCouponCode", () => {
  it("accepts the demo code, ignoring case and surrounding spaces", () => {
    for (const input of [DEMO_COUPON_CODE, "demo10", "  Demo10 "]) {
      expect(checkCouponCode(input), input).toEqual({ appliedCode: DEMO_COUPON_CODE, error: null });
    }
  });

  it("rejects any other code with a message", () => {
    for (const input of ["DEMO20", "DEMO 10", "SAVE"]) {
      expect(checkCouponCode(input), input).toEqual({ appliedCode: null, error: INVALID_COUPON_MESSAGE });
    }
    expect(INVALID_COUPON_MESSAGE).toBe("That code isn't valid.");
  });

  it("treats a blank field as removing the code, not as a mistake", () => {
    expect(checkCouponCode("")).toEqual({ appliedCode: null, error: null });
    expect(checkCouponCode("   ")).toEqual({ appliedCode: null, error: null });
  });
});
