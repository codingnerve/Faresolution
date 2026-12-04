import { describe, expect, it } from "vitest";
import { generateOrderReference, generateTransactionRef } from "./reference";

describe("generateOrderReference", () => {
  it("matches FR-XXXXXX-XXXX and is unique across calls", () => {
    const a = generateOrderReference();
    const b = generateOrderReference();
    expect(a).toMatch(/^FR-[A-Z0-9]{6}-[A-Z0-9]{4}$/);
    expect(a).not.toBe(b);
  });
});

describe("generateTransactionRef", () => {
  it("prefixes by method and is unique across calls", () => {
    expect(generateTransactionRef("paypal")).toMatch(/^DEMO-PAYPAL-[0-9a-f]{12}$/);
    expect(generateTransactionRef("razorpay")).toMatch(/^DEMO-RAZORPAY-[0-9a-f]{12}$/);
    expect(generateTransactionRef("card")).toMatch(/^DEMO-CARD-[0-9a-f]{12}$/);
    expect(generateTransactionRef("paypal")).not.toBe(generateTransactionRef("paypal"));
  });
});
