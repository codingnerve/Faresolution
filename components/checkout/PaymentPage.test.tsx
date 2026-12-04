import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PaymentPanel } from "@/components/checkout/PaymentPanel";
import { PaymentSummary } from "@/components/checkout/PaymentSummary";
import type { Order } from "@/lib/orders/types";
import { brandedTitle, MAX_TITLE_LENGTH } from "@/lib/seo";

/** What the page hands to the client component: this is what reaches the browser. */
const view = vi.hoisted(() => ({ orders: [] as unknown[] }));

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
}));
vi.mock("@/components/checkout/PaymentView", () => ({
  PaymentView: ({ order }: { order: unknown }) => {
    view.orders.push(order);
    return <div data-payment-view="" />;
  },
}));

const CUSTOMER = {
  name: "Jamie Lee",
  email: "jamie@example.com",
  phone: "+1 555 0100 0100",
  billingAddress: { line1: "1 Main St", city: "Springfield", state: "IL", postalCode: "62701", country: "US" },
};
const INPUT = {
  customer: CUSTOMER,
  items: [{ productSlug: "hubspot-crm", productName: "HubSpot CRM", unitPriceCents: 2000, quantity: 1 }],
  couponCode: null,
  subtotalCents: 2000,
  discountCents: 0,
  taxCents: 160,
  totalCents: 2160,
  paymentMethod: "paypal" as const,
};
const ORDER: Order = {
  ...INPUT,
  id: "order-1",
  orderReference: "FR-ABC123-XY12",
  paymentStatus: "pending",
  paymentAttempts: [],
  fulfillmentStatus: "awaiting_payment",
  confirmationPath: "/order-confirmation/order-1",
  createdAt: "2026-12-04T00:00:00.000Z",
  updatedAt: "2026-12-04T00:00:00.000Z",
};

const panel = (patch: Partial<Order> = {}, pending = false) =>
  renderToStaticMarkup(<PaymentPanel order={{ ...ORDER, ...patch }} onSimulate={() => {}} pending={pending} />);
const buttons = (html: string) => html.match(/<button[^>]*>/g) ?? [];

describe("PaymentPanel", () => {
  it.each(["paypal", "razorpay"] as const)("says visibly that %s is a test, and collects nothing", (paymentMethod) => {
    const html = panel({ paymentMethod });
    expect(html).toContain(
      "This is a test payment. No money is charged, and no card or bank details are asked for. Never enter a real card.",
    );
    expect(html.indexOf("No money is charged")).toBeLessThan(html.indexOf("<button"));
    expect(html).not.toMatch(/<(input|textarea|select|form|iframe)\b/);
    expect(html).toContain("$21.60");
    expect(html).toContain("FR-ABC123-XY12");
  });

  it("shows the PayPal logo for PayPal and a plain text wordmark for Razorpay", () => {
    const paypal = panel();
    expect(paypal).toContain('src="/logos/paypal.svg"');
    expect(paypal).toContain("PayPal");
    expect(paypal).not.toContain("Razorpay");
    const razorpay = panel({ paymentMethod: "razorpay" });
    expect(razorpay).toContain("Razorpay");
    expect(razorpay).not.toContain("<img");
  });

  it("offers success, with failure and pending as labelled testing controls", () => {
    const html = panel();
    expect(buttons(html)).toHaveLength(3);
    expect(html.indexOf("Developer testing controls")).toBeLessThan(html.indexOf("Simulate pending payment"));
    expect(html.indexOf("Simulate successful payment")).toBeLessThan(html.indexOf("Developer testing controls"));
    expect(html.indexOf("Developer testing controls")).toBeLessThan(html.indexOf("Simulate failed payment"));
  });

  it("disables every control while a payment is running", () => {
    for (const button of buttons(panel())) expect(button).not.toContain('disabled=""');
    for (const button of buttons(panel({}, true))) expect(button).toContain('disabled=""');
  });

  it("shows a free order as $0.00", () => {
    expect(panel({ subtotalCents: 0, taxCents: 0, totalCents: 0 })).toContain("$0.00");
  });
});

describe("PaymentSummary", () => {
  it("lists the items, discount, tax and total, and nothing about the customer", () => {
    const html = renderToStaticMarkup(
      <PaymentSummary
        order={{
          ...ORDER,
          items: [
            { productSlug: "hubspot-crm", productName: "HubSpot CRM", unitPriceCents: 1500, quantity: 2 },
            { productSlug: "notion", productName: "Notion", unitPriceCents: 1000, quantity: 1 },
          ],
          couponCode: "DEMO10",
          subtotalCents: 4000,
          discountCents: 400,
          taxCents: 288,
          totalCents: 3888,
        }}
      />,
    );
    for (const text of ["Order summary", "FR-ABC123-XY12", "HubSpot CRM", "2 × $15.00", "$30.00", "Notion", "$40.00"]) {
      expect(html).toContain(text);
    }
    expect(html).toMatch(/Discount \(DEMO10\)<\/dt><dd[^>]*>−\$4\.00</);
    expect(html).toMatch(/Tax \(8%\)<\/dt><dd[^>]*>\$2\.88</);
    expect(html).toMatch(/Total due<\/dt><dd[^>]*>\$38\.88</);
    for (const detail of ["Jamie", "jamie@example.com", "Main St"]) expect(html).not.toContain(detail);
  });

  it("labels a sample price, and only that one", () => {
    const html = renderToStaticMarkup(
      <PaymentSummary
        order={{
          ...ORDER,
          items: [
            ORDER.items[0],
            { productSlug: "outreach", productName: "Outreach", unitPriceCents: 4900, quantity: 1, samplePrice: true },
          ],
        }}
      />,
    );
    expect(html.match(/>Sample price</g)).toHaveLength(1);
    expect(html.indexOf(">Sample price<")).toBeGreaterThan(html.indexOf("Outreach"));
  });

  it("has no discount row without a discount", () => {
    expect(renderToStaticMarkup(<PaymentSummary order={ORDER} />)).not.toContain("Discount");
  });
});

describe("/checkout/pay/[orderId] page", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "fr-orders-pay-page-"));
    process.env.ORDERS_DATA_DIR = dir;
    view.orders = [];
    vi.resetModules();
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    delete process.env.ORDERS_DATA_DIR;
  });

  const load = async () => ({
    page: await import("@/app/checkout/pay/[orderId]/page"),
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
    expect(html).toMatch(/<h1[^>]*>Test payment<\/h1>/);
    expect(html).toContain("Loading your test order");
  });

  it("marks a sample price on an order saved before prices were marked", async () => {
    const { store } = await load();
    const order = await store.createOrder({
      ...INPUT,
      items: [{ productSlug: "outreach", productName: "Outreach", unitPriceCents: 4900, quantity: 1 }],
    });
    await request(order.id);
    expect(view.orders[0]).toMatchObject({ items: [{ productSlug: "outreach", samplePrice: true }] });
  });

  it("shows the panel for an unpaid order, without sending the customer's details", async () => {
    const { store } = await load();
    const order = await store.createOrder(INPUT);
    const { html, errors } = await request(order.id);
    expect(errors).toEqual([]);
    expect(html).toContain("data-payment-view");
    expect(view.orders).toHaveLength(1);
    expect(view.orders[0]).toMatchObject({ id: order.id, totalCents: 2160, paymentMethod: "paypal" });
    const sent = JSON.stringify(view.orders[0]);
    for (const detail of ["Jamie", "jamie@example.com", "555 0100", "Main St", "62701"]) expect(sent).not.toContain(detail);
  });

  it("is not found for an unknown order id", async () => {
    const { errors } = await request("not-a-real-id");
    expect(errors).toEqual(["NOT_FOUND"]);
    expect(view.orders).toEqual([]);
  });

  it("sends an order waiting for confirmation to its confirmation, offering no way to pay again", async () => {
    const { store } = await load();
    const order = await store.createOrder(INPUT);
    const attempt = { id: "a1", method: "paypal" as const, outcome: "pending" as const, transactionRef: "r", processedAt: order.createdAt };
    await store.recordPaymentAttempt(order.id, attempt, "demo_pending", "awaiting_payment");
    const { errors } = await request(order.id);
    expect(errors).toEqual([`REDIRECT ${order.confirmationPath}`]);
    expect(view.orders).toEqual([]);
  });

  it("sends an order that already succeeded to its confirmation", async () => {
    const { store } = await load();
    const order = await store.createOrder(INPUT);
    const attempt = { id: "a1", method: "paypal" as const, outcome: "success" as const, transactionRef: "r", processedAt: order.createdAt };
    await store.recordPaymentAttempt(order.id, attempt, "demo_success", "processing");
    const { errors } = await request(order.id);
    expect(errors).toEqual([`REDIRECT ${order.confirmationPath}`]);
    expect(view.orders).toEqual([]);
  });
});
