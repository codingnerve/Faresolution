import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { simulatePayment } from "./simulate";

describe("simulatePayment", () => {
  beforeEach(() => { delete process.env.DEMO_PAYMENT_FORCE_OUTCOME; });
  afterEach(() => { delete process.env.DEMO_PAYMENT_FORCE_OUTCOME; });

  it("honours the requested outcome by default", () => {
    expect(simulatePayment({ method: "paypal", requestedOutcome: "success" }).outcome).toBe("success");
    expect(simulatePayment({ method: "razorpay", requestedOutcome: "failure" }).outcome).toBe("failure");
  });

  it("an env override wins over the requested outcome", () => {
    process.env.DEMO_PAYMENT_FORCE_OUTCOME = "failure";
    expect(simulatePayment({ method: "paypal", requestedOutcome: "success" }).outcome).toBe("failure");
  });

  it("simulates a pending outcome, whether requested or forced", () => {
    expect(simulatePayment({ method: "paypal", requestedOutcome: "pending" }).outcome).toBe("pending");
    process.env.DEMO_PAYMENT_FORCE_OUTCOME = "pending";
    expect(simulatePayment({ method: "paypal", requestedOutcome: "success" }).outcome).toBe("pending");
    expect(simulatePayment({ method: "paypal", requestedOutcome: "failure" }).outcome).toBe("pending");
  });

  it("ignores an invalid env override value", () => {
    process.env.DEMO_PAYMENT_FORCE_OUTCOME = "banana";
    expect(simulatePayment({ method: "paypal", requestedOutcome: "success" }).outcome).toBe("success");
  });

  it("returns a transaction ref matching the method and an ISO processedAt", () => {
    const result = simulatePayment({ method: "razorpay", requestedOutcome: "success" });
    expect(result.transactionRef).toMatch(/^DEMO-RAZORPAY-/);
    expect(() => new Date(result.processedAt).toISOString()).not.toThrow();
  });
});
