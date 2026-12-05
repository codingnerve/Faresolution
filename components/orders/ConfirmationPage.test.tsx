import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmationDocument } from "@/components/orders/ConfirmationDocument";
import { PrintButton } from "@/components/orders/PrintButton";
import type { Order, PaymentAttempt } from "@/lib/orders/types";
import { brandedTitle, MAX_TITLE_LENGTH } from "@/lib/seo";

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
}));

const BANNER = "Test transaction — demo payment, not a real charge";
const DELIVERY = "will be shown as &quot;delivered&quot; within 24 hours";
const NOTHING_SENT = "No software is actually sent: this is a test environment.";

const INPUT = {
  customer: {
    name: "Jamie Lee",
    email: "jamie@example.com",
    phone: "+1 555 0100 0100",
    billingAddress: {
      line1: "1 Main St",
      line2: "Suite 4",
      city: "Springfield",
      state: "IL",
      postalCode: "62701",
      country: "United States",
    },
  },
  items: [
    { productSlug: "hubspot-crm", productName: "HubSpot CRM", unitPriceCents: 2000, quantity: 3 },
    { productSlug: "asana", productName: "Asana", unitPriceCents: 1099, quantity: 1 },
  ],
  couponCode: null,
  subtotalCents: 7099,
  discountCents: 0,
  taxCents: 568,
  totalCents: 7667,
  paymentMethod: "paypal" as const,
};
const attempt = (outcome: PaymentAttempt["outcome"], transactionRef: string): PaymentAttempt => ({
  id: transactionRef,
  method: "paypal",
  outcome,
  transactionRef,
  processedAt: "2026-12-04T00:01:00.000Z",
});
const ORDER: Order = {
  ...INPUT,
  id: "order-1",
  orderReference: "FR-ABC123-XY12",
  paymentStatus: "demo_success",
  paymentAttempts: [attempt("failure", "DEMO-PAYPAL-000000000001"), attempt("success", "DEMO-PAYPAL-000000000002")],
  fulfillmentStatus: "processing",
  confirmationPath: "/order-confirmation/order-1",
  createdAt: "2026-12-04T00:00:00.000Z",
  updatedAt: "2026-12-04T00:01:00.000Z",
};
const FAILED: Partial<Order> = {
  paymentStatus: "demo_failed",
  paymentAttempts: [attempt("failure", "DEMO-PAYPAL-000000000001")],
  fulfillmentStatus: "awaiting_payment",
};

const PENDING: Partial<Order> = {
  paymentStatus: "demo_pending",
  paymentAttempts: [attempt("pending", "DEMO-PAYPAL-000000000003")],
  fulfillmentStatus: "awaiting_payment",
};

const document = (patch: Partial<Order> = {}, variant: "customer" | "admin" = "customer") =>
  renderToStaticMarkup(<ConfirmationDocument order={{ ...ORDER, ...patch }} variant={variant} />);
/** Visible words only, one space between elements. */
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("ConfirmationDocument", () => {
  it.each(["customer", "admin"] as const)("says it is a test, first, in the %s variant", (variant) => {
    for (const patch of [{}, FAILED, PENDING, { paymentStatus: "pending" as const, paymentAttempts: [] }]) {
      const html = document(patch, variant);
      expect(text(html).startsWith(BANNER)).toBe(true);
      expect(text(html)).toContain("No real money moves and no software is sent.");
      expect(text(html)).toContain("This is not an invoice or a tax receipt.");
    }
  });

  it("keeps the banner in print without relying on a background colour", () => {
    const banner = /<div data-demo-banner="" class="([^"]*)"/.exec(document())?.[1] ?? "";
    expect(banner).toMatch(/\bborder-4\b/);
    expect(banner).not.toContain("print:hidden");
    // Printed pages after the first are labelled too: a table header row repeats on each.
    expect(document()).toMatch(/<thead[^>]*><tr class="hidden print:table-row"><td colSpan="4"[^>]*>Test \/ demo/);
    expect(text(document())).toContain("End of demo record. Test transaction, not a real charge.");
  });

  it("shows the references, status, method, customer and billing address", () => {
    const words = text(document());
    expect(words).toContain("Order reference FR-ABC123-XY12");
    expect(words).toContain("Demo transaction reference DEMO-PAYPAL-000000000002");
    expect(words).not.toContain("DEMO-PAYPAL-000000000001");
    expect(words).toContain("Demo payment successful");
    expect(words).toContain("Payment method PayPal Customer");
    expect(words).toContain("Order record");
    for (const detail of ["Jamie Lee", "jamie@example.com", "1 Main St", "Suite 4", "Springfield, IL 62701", "United States"]) {
      expect(words).toContain(detail);
    }
    expect(text(document({ paymentMethod: "razorpay" }))).toContain("Payment method Razorpay Customer");
  });

  it("lists the items in a table with row and column headers, and line totals", () => {
    const html = document();
    expect(html).toMatch(/<caption[^>]*>Items<\/caption>/);
    expect(html.match(/scope="col"/g)).toHaveLength(4);
    expect(html.match(/scope="row"/g)).toHaveLength(2);
    expect(text(html)).toContain("HubSpot CRM 3 $20.00 $60.00");
    expect(text(html)).toContain("Asana 1 $10.99 $10.99");
  });

  it("breaks down the totals, with a discount row only when there is a discount", () => {
    const plain = text(document());
    expect(plain).toContain("Subtotal $70.99 Tax (8%) $5.68 Total (not charged) $76.67");
    expect(plain).not.toMatch(/discount/i);
    const discounted = text(
      document({ couponCode: "DEMO10", discountCents: 710, taxCents: 511, totalCents: 6900 }),
    );
    expect(discounted).toContain("Subtotal $70.99 Discount (DEMO10) −$7.10 Tax (8%) $5.11 Total (not charged) $69.00");
  });

  it("labels a sample price beside its item, and no other", () => {
    expect(document()).not.toContain("Sample price");
    const words = text(document({ items: [ORDER.items[0], { ...ORDER.items[1], samplePrice: true }] }));
    expect(words).toContain("Asana Sample price 1 $10.99 $10.99");
    expect(words.match(/Sample price/g)).toHaveLength(1);
  });

  it("describes a simulated delivery after success, and says nothing is really sent", () => {
    const html = document();
    expect(html).toContain(DELIVERY);
    expect(html).toContain(NOTHING_SENT);
  });

  it("no longer says delivery is to come once the order is delivered", () => {
    const words = text(document({ fulfillmentStatus: "delivered" }));
    expect(words).toContain("Your order has been marked as &quot;delivered&quot;.");
    expect(words).not.toContain("24 hours");
    expect(words).not.toContain("will be");
    expect(words).toContain(NOTHING_SENT);
  });

  it.each([
    ["processing", "Demo delivery: not yet marked delivered."],
    ["delivered", "Demo delivery: marked delivered."],
  ] as const)("words the delivery note neutrally for the admin while %s", (fulfillmentStatus, note) => {
    const words = text(document({ fulfillmentStatus }, "admin"));
    expect(words).toContain(note);
    expect(words).not.toMatch(/\byour\b/i);
    expect(words).not.toContain("24 hours");
    expect(words).toContain(NOTHING_SENT);
  });

  it.each(["demo_failed", "demo_pending", "pending"] as const)("gives no delivery note while %s", (paymentStatus) => {
    const html = document({ ...FAILED, paymentStatus });
    expect(html).not.toContain("24 hours");
    expect(html).not.toContain("delivered");
    expect(html).not.toContain(NOTHING_SENT);
    expect(html).not.toContain("Demo payment successful");
    const labels = { demo_failed: "Demo payment failed", demo_pending: "Demo payment pending", pending: "Awaiting payment" };
    expect(html).toContain(labels[paymentStatus]);
  });

  it.each(["customer", "admin"] as const)("says a submitted payment is pending confirmation, in the %s variant", (variant) => {
    const words = text(document(PENDING, variant));
    expect(words).toContain("Payment pending confirmation");
    expect(words).toContain("Nothing has been charged");
    expect(words).toContain("Demo transaction reference DEMO-PAYPAL-000000000003");
    expect(words).not.toMatch(/deliver|24 hours|will be sent/i);
  });

  it("keeps the on-screen reload instruction off the printout", () => {
    expect(document(PENDING)).toMatch(/<span class="print:hidden"> ?Reload this page later to see the result\.<\/span>/);
    expect(document(PENDING, "admin")).not.toContain("Reload this page");
  });

  it.each([{}, FAILED, { paymentStatus: "pending" as const, paymentAttempts: [] }])(
    "says nothing about confirmation for any other status",
    (patch) => {
      expect(document(patch)).not.toContain("pending confirmation");
    },
  );

  it("copes with an order that has no payment attempt", () => {
    expect(text(document({ paymentStatus: "pending", paymentAttempts: [] }, "admin"))).toContain(
      "Demo transaction reference None yet",
    );
  });

  it("offers Print to the customer only", () => {
    expect(document()).toMatch(/<button[^>]*>.*Print this record<\/button>/);
    const admin = document({}, "admin");
    expect(admin).not.toContain("<button");
    expect(admin).not.toContain("Print this");
  });

  it("prints when the button is pressed", () => {
    const print = vi.fn();
    vi.stubGlobal("window", { print });
    try {
      PrintButton().props.onClick();
    } finally {
      vi.unstubAllGlobals();
    }
    expect(print).toHaveBeenCalledOnce();
  });

  it("collects nothing and shows no phone, card or bank detail", () => {
    const html = document();
    expect(html).not.toMatch(/<(input|textarea|select|form|iframe)\b/);
    expect(html).not.toContain("555 0100");
    expect(text(html)).not.toMatch(/card number|cvv|password|bank/i);
  });
});

describe("/order-confirmation/[orderId] page", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "fr-orders-confirmation-page-"));
    process.env.ORDERS_DATA_DIR = dir;
    vi.resetModules();
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    delete process.env.ORDERS_DATA_DIR;
  });

  const load = async () => ({
    page: await import("@/app/order-confirmation/[orderId]/page"),
    store: (await import("@/lib/orders/store")).orderStore,
  });

  /** The whole page, waiting for the order; errors thrown inside the boundary are collected. */
  async function request(orderId: string) {
    const { page } = await load();
    const Page = page.default;
    const errors: string[] = [];
    const stream = await renderToReadableStream(
      <Page params={Promise.resolve({ orderId })} searchParams={Promise.resolve({})} />,
      { onError: (error) => void errors.push((error as Error).message) },
    );
    await stream.allReady;
    return { html: await new Response(stream).text(), errors };
  }

  async function paidOrder(outcome: PaymentAttempt["outcome"]) {
    const { store } = await load();
    const order = await store.createOrder(INPUT);
    await store.recordPaymentAttempt(
      order.id,
      attempt(outcome, "DEMO-PAYPAL-00000000000a"),
      ({ success: "demo_success", failure: "demo_failed", pending: "demo_pending" } as const)[outcome],
      outcome === "success" ? "processing" : "awaiting_payment",
    );
    return order;
  }

  it("is kept out of search results, with a title that fits and no canonical", async () => {
    const { page } = await load();
    expect(page.metadata.robots).toEqual({ index: false, follow: true });
    expect(page.metadata.alternates).toBeUndefined();
    expect(brandedTitle(page.metadata.title as string).length).toBeLessThanOrEqual(MAX_TITLE_LENGTH);
  });

  it("says it is a test before the order has loaded", async () => {
    const { page } = await load();
    const Page = page.default;
    const html = renderToStaticMarkup(<Page params={new Promise(() => {})} searchParams={Promise.resolve({})} />);
    expect(html).toMatch(/<h1[^>]*>Test order summary<\/h1>/);
    expect(html).toContain("Loading your test order");
    // The print styles in globals.css find the page by this marker.
    expect(html).toMatch(/^<div data-demo-record-page=""/);
  });

  it("confirms a successful order with the customer's details from the store", async () => {
    const order = await paidOrder("success");
    const { html, errors } = await request(order.id);
    expect(errors).toEqual([]);
    expect(text(html)).toContain(BANNER);
    expect(html).toContain(order.orderReference);
    expect(html).toContain("DEMO-PAYPAL-00000000000a");
    expect(html).toContain("jamie@example.com");
    expect(html).toContain(DELIVERY);
    expect(html).toContain(NOTHING_SENT);
    expect(html).toContain("Print this record");
    expect(html).not.toContain(`/checkout/pay/${order.id}`);
  });

  it("shows a failed order without delivery notes, linking back to its pay page", async () => {
    const order = await paidOrder("failure");
    const { html, errors } = await request(order.id);
    expect(errors).toEqual([]);
    expect(text(html)).toContain(BANNER);
    expect(html).toContain("Demo payment failed");
    expect(html).not.toContain("24 hours");
    expect(html).not.toContain(NOTHING_SENT);
    expect(html).toContain(`href="/checkout/pay/${order.id}"`);
  });

  it("shows a payment waiting for confirmation, with no way to pay again and no delivery promise", async () => {
    const order = await paidOrder("pending");
    const { html, errors } = await request(order.id);
    expect(errors).toEqual([]);
    expect(text(html)).toContain(BANNER);
    expect(html).toContain("Payment pending confirmation");
    expect(html).toContain("DEMO-PAYPAL-00000000000a");
    expect(html).not.toContain("24 hours");
    expect(html).not.toContain(NOTHING_SENT);
    expect(html).not.toContain(`/checkout/pay/${order.id}`);
  });

  it("marks a sample price on an order saved before prices were marked", async () => {
    const { store } = await load();
    const order = await store.createOrder({
      ...INPUT,
      items: [{ productSlug: "outreach", productName: "Outreach", unitPriceCents: 4900, quantity: 1 }],
    });
    await store.recordPaymentAttempt(order.id, attempt("success", "DEMO-PAYPAL-00000000000b"), "demo_success", "processing");
    const { html } = await request(order.id);
    expect(text(html)).toContain("Outreach Sample price");
  });

  it("sends an order awaiting payment to its pay page", async () => {
    const { store } = await load();
    const order = await store.createOrder(INPUT);
    const { html, errors } = await request(order.id);
    expect(errors).toEqual([`REDIRECT /checkout/pay/${order.id}`]);
    expect(html).not.toContain("jamie@example.com");
  });

  it("is not found for an unknown order id", async () => {
    const { errors } = await request("not-a-real-id");
    expect(errors).toEqual(["NOT_FOUND"]);
  });
});
