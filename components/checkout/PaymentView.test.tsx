/** How the pay page answers a payment, in particular when an order has no attempts left. */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PaymentPanel } from "@/components/checkout/PaymentPanel";
import { MIN_PROCESSING_MS, nextPaymentStep, PaymentView, requestPayment } from "@/components/checkout/PaymentView";
import { payOrderAction } from "@/lib/orders/actions";
import { MAX_PAYMENT_ATTEMPTS, PAYMENT_LIMIT_MESSAGE } from "@/lib/orders/limits";
import type { Order, PaymentAttempt, PaymentMethod, PaymentStatus } from "@/lib/orders/types";
import { TEST_CARDS } from "@/lib/payments/test-cards";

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

function order(
  count: number,
  paymentStatus: PaymentStatus = count ? "demo_failed" : "pending",
  paymentMethod: PaymentMethod = "paypal",
): Order {
  return {
    id: "order-1",
    orderReference: "FR-ABC123-XY12",
    customer: { name: "", email: "", phone: "", billingAddress: { line1: "", city: "", state: "", postalCode: "", country: "" } },
    items: [{ productSlug: "hubspot-crm", productName: "HubSpot CRM", unitPriceCents: 2000, quantity: 1 }],
    couponCode: null,
    subtotalCents: 2000,
    discountCents: 0,
    taxCents: 160,
    totalCents: 2160,
    paymentMethod,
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

  it("calls a declined test card a decline", () => {
    expect(nextPaymentStep({ ok: true, order: order(1, "demo_failed", "card") })).toEqual({
      error: "The test card was declined. Nothing was charged, and you can try again.",
      exhausted: false,
    });
    expect(nextPaymentStep({ ok: true, order: order(MAX_PAYMENT_ATTEMPTS, "demo_failed", "card") })).toEqual({
      error: `The test card was declined. Nothing was charged. ${PAYMENT_LIMIT_MESSAGE}`,
      exhausted: true,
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

describe("requestPayment", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.mocked(payOrderAction).mockReset();
  });

  it.each(TEST_CARDS.map((card) => [card.outcome] as const))(
    "sends the server the order id and the %s outcome, and nothing else",
    async (outcome) => {
      vi.mocked(payOrderAction).mockResolvedValue({ ok: true, order: order(1, "demo_success", "card") });
      await requestPayment("order-1", outcome, 0);
      expect(payOrderAction).toHaveBeenCalledTimes(1);
      const [args, ...rest] = vi.mocked(payOrderAction).mock.calls[0];
      expect(rest).toEqual([]);
      expect(args).toStrictEqual({ orderId: "order-1", requestedOutcome: outcome });
      expect(Object.keys(args).sort()).toEqual(["orderId", "requestedOutcome"]);
    },
  );

  it("passes on what the page should do next", async () => {
    vi.mocked(payOrderAction).mockResolvedValue({ ok: true, order: order(1, "demo_pending", "card") });
    await expect(requestPayment("order-1", "pending", 0)).resolves.toEqual({
      confirmationPath: "/order-confirmation/order-1",
    });
  });

  it("keeps the processing steps up for at least the minimum, however fast the server answers", async () => {
    expect(MIN_PROCESSING_MS).toBeGreaterThanOrEqual(1500);
    vi.useFakeTimers();
    vi.mocked(payOrderAction).mockResolvedValue({ ok: true, order: order(1, "demo_success", "card") });
    let settled = false;
    const done = requestPayment("order-1", "success").then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(MIN_PROCESSING_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(settled).toBe(true);
  });
});

describe("pay page for a test card order", () => {
  it("shows the card form beside the order summary", () => {
    const view = html(renderToStaticMarkup(<PaymentView order={order(0, "pending", "card")} />));
    expect(view).toContain("Pay $21.60 (test)");
    expect(view).toContain("Order summary");
    expect(view).toContain("HubSpot CRM");
    expect(view).not.toContain("Simulate");
  });

  it("replaces the card form with a way to start again once no attempts are left", () => {
    const view = html(renderToStaticMarkup(<PaymentView order={order(MAX_PAYMENT_ATTEMPTS, "demo_failed", "card")} />));
    expect(view).toContain(PAYMENT_LIMIT_MESSAGE);
    expect(view).not.toContain("<input");
    expect(view).not.toContain("<button");
    expect(view).toContain('href="/cart"');
  });
});
