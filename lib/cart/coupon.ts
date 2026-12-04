/**
 * Checks a typed coupon code for the cart's live preview of the totals. It
 * decides nothing about an order: the server re-checks the code when one is
 * created.
 */
import { DEMO_COUPON_CODE } from "@/lib/orders/pricing";

export const INVALID_COUPON_MESSAGE = "That code isn't valid.";

/** The code to price with and the error to show; a blank field removes the code without an error. */
export function checkCouponCode(input: string): { appliedCode: string | null; error: string | null } {
  const code = input.trim().toUpperCase();
  if (code === "") return { appliedCode: null, error: null };
  if (code === DEMO_COUPON_CODE) return { appliedCode: DEMO_COUPON_CODE, error: null };
  return { appliedCode: null, error: INVALID_COUPON_MESSAGE };
}
