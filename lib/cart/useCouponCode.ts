"use client";

/**
 * The coupon field shared by `/cart` and `/checkout`. The applied code is kept
 * in this browser (through `lib/storage.ts`, so in memory when storage fails),
 * which carries it from the cart to the checkout. It only previews totals:
 * `createOrderAction` re-checks whatever it is sent.
 */
import { useState } from "react";
import { readList, useStoredList, writeList } from "@/lib/storage";
import { checkCouponCode } from "./coupon";

export const COUPON_STORAGE_KEY = "faresolution:coupon";

/** Stored as a list of at most one code; anything but a known code counts as none. */
function appliedFrom(stored: readonly string[]): string | null {
  return checkCouponCode(stored[0] ?? "").appliedCode;
}

export function readAppliedCoupon(): string | null {
  return appliedFrom(readList(COUPON_STORAGE_KEY));
}

/** Checks `input` and remembers the outcome: a wrong or blank code removes any applied one. */
export function applyCouponCode(input: string): ReturnType<typeof checkCouponCode> {
  const result = checkCouponCode(input);
  writeList(COUPON_STORAGE_KEY, result.appliedCode ? [result.appliedCode] : []);
  return result;
}

export function clearAppliedCoupon(): void {
  writeList(COUPON_STORAGE_KEY, []);
}

export interface UseCouponCode {
  /** The text for the code field. */
  draft: string;
  /** The code the totals are priced with, and the one to send with an order. */
  appliedCode: string | null;
  error: string | null;
  setDraft: (value: string) => void;
  apply: () => void;
  clear: () => void;
}

/** No code on the server or during hydration, then the one stored in this browser. */
export function useCouponCode(): UseCouponCode {
  const [stored] = useStoredList(COUPON_STORAGE_KEY);
  const appliedCode = appliedFrom(stored);
  /** What was typed; `null` when the field just shows the applied code. */
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const draft = typed ?? appliedCode ?? "";

  return {
    draft,
    appliedCode,
    error,
    setDraft: (value) => {
      setTyped(value);
      setError(null);
    },
    apply: () => {
      const result = applyCouponCode(draft);
      setError(result.error);
      setTyped(result.error ? draft : null);
    },
    clear: () => {
      clearAppliedCoupon();
      setTyped(null);
      setError(null);
    },
  };
}
