/**
 * Demo payment simulator. This is the only place a demo payment's outcome is
 * decided. `DEMO_PAYMENT_FORCE_OUTCOME` ("success" | "failure" | "pending")
 * overrides the requested outcome; any other value is ignored.
 */
import { generateTransactionRef } from "@/lib/orders/reference";
import type { PaymentMethod, PaymentOutcome } from "@/lib/orders/types";

function forcedOutcome(): PaymentOutcome | null {
  const value = process.env.DEMO_PAYMENT_FORCE_OUTCOME;
  return value === "success" || value === "failure" || value === "pending" ? value : null;
}

export function simulatePayment(input: { method: PaymentMethod; requestedOutcome: PaymentOutcome }): {
  outcome: PaymentOutcome;
  transactionRef: string;
  processedAt: string;
} {
  return {
    outcome: forcedOutcome() ?? input.requestedOutcome,
    transactionRef: generateTransactionRef(input.method),
    processedAt: new Date().toISOString(),
  };
}
