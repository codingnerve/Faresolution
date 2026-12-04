/** How the pay page answers a payment, in particular when an order has no attempts left. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PaymentPanel } from "@/components/checkout/PaymentPanel";
import { nextPaymentStep, PaymentView } from "@/components/checkout/PaymentView";
import { MAX_PAYMENT_ATTEMPTS, PAYMENT_LIMIT_MESSAGE } from "@/lib/orders/limits";
import type { Order, PaymentAttempt, PaymentStatus } from "@/lib/orders/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("@/lib/orders/actions", () => ({ payOrderAction: vi.fn() }));

const attempts = (count: number): PaymentAttempt[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `a${i}`,
    method: "paypal",
    outcome: "failure",
    transactionRef: "r",
    processedAt: "2026-12-04T00:00:00.000Z",
  }));

function order(count: number, paymentStatus: PaymentStatus = count ? "demo_failed" : "pending"): Order {
  return {
    id: "order-1",
    orderReference: "FR-ABC123-XY12",
    customer: { name: "", email: "", phone: "", billingAddress: { line1: "", city: "", state: "", postalCode: "", country: "" } },
    items: [],
    couponCode: null,
    subtotalCents: 2000,
    discountCents: 0,
    taxCents: 160,
    totalCents: 2160,
    paymentMethod: "paypal",
    paymentStatus,
    paymentAttempts: attempts(count),
    fulfillmentStatus: "awaiting_payment",
    confirmationPath: "/order-confirmation/order-1",
    createdAt: "2026-12-04T00:00:00.000Z",
    updatedAt: "2026-12-04T00:00:00.000Z",
  };
}

const html = (value: string) => value.replace(/&#x27;/g, "'");

describe("the limit message", () => {
  it("says the limit and to start a new order", () => {
    expect(PAYMENT_LIMIT_MESSAGE).toContain(`${MAX_PAYMENT_ATTEMPTS} payment attempts`);
    expect(PAYMENT_LIMIT_MESSAGE).toMatch(/start a new order/i);
  });
});

describe("nextPaymentStep", () => {
  it("offers another try after a failure with attempts left", () => {
    expect(nextPaymentStep({ ok: true, order: order(MAX_PAYMENT_ATTEMPTS - 1) })).toEqual({
      error: "Payment failed (demo). Nothing was charged, and you can try again.",
      exhausted: false,
    });
  });

  it("does not offer another try after the last allowed failure", () => {
    expect(nextPaymentStep({ ok: true, order: order(MAX_PAYMENT_ATTEMPTS) })).toEqual({
      error: `Payment failed (demo). Nothing was charged. ${PAYMENT_LIMIT_MESSAGE}`,
      exhausted: true,
    });
  });

  it("shows the server's refusal and closes the order when it is the limit", () => {
    expect(nextPaymentStep({ ok: false, error: PAYMENT_LIMIT_MESSAGE })).toEqual({
      error: PAYMENT_LIMIT_MESSAGE,
      exhausted: true,
    });
    expect(nextPaymentStep({ ok: false, error: "Order not found." })).toEqual({
      error: "Order not found.",
      exhausted: false,
    });
  });

  it.each(["demo_success", "demo_pending"] as const)("moves to the confirmation on %s, even on the last allowed attempt", (status) => {
    expect(nextPaymentStep({ ok: true, order: order(MAX_PAYMENT_ATTEMPTS, status) })).toEqual({
      confirmationPath: "/order-confirmation/order-1",
    });
  });
});

describe("pay page for an order with no attempts left", () => {
  it("replaces every simulation control with a way to start again", () => {
    const panel = renderToStaticMarkup(<PaymentPanel order={order(MAX_PAYMENT_ATTEMPTS)} onSimulate={() => {}} pending={false} exhausted />);
    expect(panel).not.toContain("<button");
    expect(panel).not.toContain("Simulate");
    expect(panel).toMatch(/<a[^>]*href="\/cart"[^>]*>Start a new order<\/a>/);
    expect(panel).toContain("FR-ABC123-XY12");
    expect(panel).toContain("This is a DEMO payment screen.");
  });

  it("says why as soon as the page opens", () => {
    const view = html(renderToStaticMarkup(<PaymentView order={order(MAX_PAYMENT_ATTEMPTS)} />));
    expect(view).toContain(PAYMENT_LIMIT_MESSAGE);
    expect(view).not.toContain("<button");
    expect(view).toContain('href="/cart"');
  });

  it("is unchanged while an attempt is left", () => {
    const view = html(renderToStaticMarkup(<PaymentView order={order(MAX_PAYMENT_ATTEMPTS - 1)} />));
    expect(view).not.toContain(PAYMENT_LIMIT_MESSAGE);
    expect(view.match(/<button/g)).toHaveLength(3);
    expect(view).not.toContain("Start a new order");
  });
});
