/**
 * Reference generators for demo orders and payment transactions. Server-only:
 * they use `node:crypto` for unpredictable values.
 */
import { randomBytes, randomInt } from "node:crypto";
import type { PaymentMethod } from "@/lib/orders/types";

const BASE36 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function randomBase36(length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += BASE36[randomInt(BASE36.length)];
  }
  return out;
}

/** Order reference in the form `FR-XXXXXX-XXXX` (uppercase base36). */
export function generateOrderReference(): string {
  return `FR-${randomBase36(6)}-${randomBase36(4)}`;
}

/** Demo transaction reference in the form `DEMO-CARD-<12 hex>`, `DEMO-PAYPAL-<12 hex>` or `DEMO-RAZORPAY-<12 hex>`. */
export function generateTransactionRef(method: PaymentMethod): string {
  const prefix = method.toUpperCase();
  return `DEMO-${prefix}-${randomBytes(6).toString("hex")}`;
}
