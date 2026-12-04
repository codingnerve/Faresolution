import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getProduct } from "@/lib/data";
import { MAX_ORDER_LINES } from "@/lib/orders/limits";
import { computeOrderTotals, demoUnitPriceCents } from "@/lib/orders/pricing";
import type { Order } from "@/lib/orders/types";
import { HONEYPOT_ERROR, HONEYPOT_FIELD } from "@/lib/validation";
import type { createOrderAction as CreateOrderAction } from "./actions";

// createOrderAction imports the default `orderStore` singleton; point ORDERS_DATA_DIR at a
// temp dir before importing the module under test so the singleton binds to it.
let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "fr-orders-action-")); process.env.ORDERS_DATA_DIR = dir; vi.resetModules(); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); delete process.env.ORDERS_DATA_DIR; });

const CUSTOMER = {
  name: "Jamie Lee", email: "jamie@example.com", phone: "+1 555 0100 0100",
  billingAddress: { line1: "1 Main St", city: "Springfield", state: "IL", postalCode: "62701", country: "US" },
};

describe("createOrderAction", () => {
  it("creates a pending order from a valid cart, ignoring any client-sent price", async () => {
    const { createOrderAction } = await import("./actions");
    const result = await createOrderAction({
      items: [{ slug: "hubspot-crm", quantity: 2 }], couponCode: null, customer: CUSTOMER, paymentMethod: "paypal",
    });
    expect(result.ok).toBe(true);
  });

  it("rejects an empty cart", async () => {
    const { createOrderAction } = await import("./actions");
    const result = await createOrderAction({ items: [], couponCode: null, customer: CUSTOMER, paymentMethod: "paypal" });
    expect(result.ok).toBe(false);
  });

  it("rejects an unknown product slug", async () => {
    const { createOrderAction } = await import("./actions");
    const result = await createOrderAction({
      items: [{ slug: "not-a-real-product", quantity: 1 }], couponCode: null, customer: CUSTOMER, paymentMethod: "paypal",
    });
    expect(result.ok).toBe(false);
  });

  it("rejects a quantity over the cap and a non-positive quantity", async () => {
    const { createOrderAction } = await import("./actions");
    const tooMany = await createOrderAction({ items: [{ slug: "hubspot-crm", quantity: 999 }], couponCode: null, customer: CUSTOMER, paymentMethod: "paypal" });
    const zero = await createOrderAction({ items: [{ slug: "hubspot-crm", quantity: 0 }], couponCode: null, customer: CUSTOMER, paymentMethod: "paypal" });
    expect(tooMany.ok).toBe(false);
    expect(zero.ok).toBe(false);
  });

  it("rejects a cart with the same slug listed twice", async () => {
    const { createOrderAction } = await import("./actions");
    const result = await createOrderAction({
      items: [{ slug: "hubspot-crm", quantity: 1 }, { slug: "hubspot-crm", quantity: 2 }], couponCode: null, customer: CUSTOMER, paymentMethod: "paypal",
    });
    expect(result.ok).toBe(false);
  });

  it("rejects invalid customer details", async () => {
    const { createOrderAction } = await import("./actions");
    const result = await createOrderAction({
      items: [{ slug: "hubspot-crm", quantity: 1 }], couponCode: null, customer: { ...CUSTOMER, email: "nope" }, paymentMethod: "paypal",
    });
    expect(result.ok).toBe(false);
  });
});

// --- What gets persisted, and what a direct POST can throw at the action ---------------

const REQUEST = {
  items: [{ slug: "hubspot-crm", quantity: 2 }],
  couponCode: null as string | null,
  customer: CUSTOMER,
  paymentMethod: "razorpay" as const,
};

const ordersFile = () => join(dir, "orders.json");
const storedOrders = (): Order[] =>
  existsSync(ordersFile()) ? (JSON.parse(readFileSync(ordersFile(), "utf8")) as Order[]) : [];

/** Calls the action the way a hand-written POST could: with anything at all. */
async function post(input: unknown) {
  const { createOrderAction } = await import("./actions");
  return createOrderAction(input as Parameters<typeof CreateOrderAction>[0]);
}

describe("createOrderAction: the persisted order", () => {
  it("takes names, prices and totals from the catalogue, not from the client", async () => {
    const product = (await getProduct("hubspot-crm"))!;
    const unitPriceCents = demoUnitPriceCents(product);
    expect(unitPriceCents).toBeGreaterThan(0);

    const result = await post({
      ...REQUEST,
      items: [{ slug: "hubspot-crm", quantity: 2, unitPriceCents: 1, price: "$0", productName: "Free stuff" }],
      subtotalCents: 1,
      totalCents: 1,
      paymentStatus: "demo_success",
      customer: { ...CUSTOMER, cardNumber: "4111111111111111", [HONEYPOT_FIELD]: "" },
    });

    const [order, ...others] = storedOrders();
    expect(others).toEqual([]);
    expect(result).toEqual({ ok: true, orderId: order.id });
    expect(order.items).toEqual([
      { productSlug: "hubspot-crm", productName: product.name, unitPriceCents, quantity: 2 },
    ]);
    const totals = computeOrderTotals([{ unitPriceCents, quantity: 2 }], null);
    expect(order).toMatchObject({
      subtotalCents: totals.subtotalCents,
      discountCents: 0,
      taxCents: totals.taxCents,
      totalCents: totals.totalCents,
      couponCode: null,
      paymentMethod: "razorpay",
      paymentStatus: "pending",
      paymentAttempts: [],
      fulfillmentStatus: "awaiting_payment",
    });
    // Only the fields the checkout asks for are stored.
    expect(order.customer).toEqual(CUSTOMER);
  });

  it("applies the demo coupon itself and stores its canonical spelling", async () => {
    await post({ ...REQUEST, couponCode: "  demo10 " });
    const [order] = storedOrders();
    expect(order.couponCode).toBe("DEMO10");
    expect(order.discountCents).toBeGreaterThan(0);
    expect(order.totalCents).toBe(order.subtotalCents - order.discountCents + order.taxCents);
  });

  it("gives no discount for a code it does not know, and does not store it", async () => {
    const result = await post({ ...REQUEST, couponCode: "DEMO99" });
    expect(result.ok).toBe(true);
    expect(storedOrders()[0]).toMatchObject({ couponCode: null, discountCents: 0 });
  });
});

describe("createOrderAction: hostile input", () => {
  const manyLines = Array.from({ length: MAX_ORDER_LINES + 1 }, (_, i) => ({ slug: `product-${i}`, quantity: 1 }));
  const line = (patch: Record<string, unknown>) => ({ ...REQUEST, items: [{ slug: "hubspot-crm", quantity: 1, ...patch }] });

  const cases: [string, unknown][] = [
    ["no argument", undefined],
    ["null", null],
    ["a string", "give me software"],
    ["an array", []],
    ["an empty object", {}],
    ["items missing", { ...REQUEST, items: undefined }],
    ["items as a string", { ...REQUEST, items: "hubspot-crm" }],
    ["items as an array-like object", { ...REQUEST, items: { length: 1, 0: { slug: "hubspot-crm", quantity: 1 } } }],
    ["a null item", { ...REQUEST, items: [null] }],
    ["a string item", { ...REQUEST, items: ["hubspot-crm"] }],
    ["an oversized items array", { ...REQUEST, items: manyLines }],
    ["a huge items array", { ...REQUEST, items: new Array(200_000).fill({ slug: "hubspot-crm", quantity: 1 }) }],
    ["a numeric slug", line({ slug: 7 })],
    ["a prototype slug", line({ slug: "__proto__" })],
    ["an inherited-name slug", line({ slug: "constructor" })],
    ["a text quantity", line({ quantity: "2" })],
    ["a fractional quantity", line({ quantity: 1.5 })],
    ["a negative quantity", line({ quantity: -1 })],
    ["a NaN quantity", line({ quantity: Number.NaN })],
    ["an infinite quantity", line({ quantity: Number.POSITIVE_INFINITY })],
    ["one good and one unknown product", { ...REQUEST, items: [...REQUEST.items, { slug: "nope", quantity: 1 }] }],
    ["an unknown payment method", { ...REQUEST, paymentMethod: "stripe" }],
    ["no payment method", { ...REQUEST, paymentMethod: undefined }],
    ["a numeric coupon", { ...REQUEST, couponCode: 10 }],
    ["an object coupon", { ...REQUEST, couponCode: { toUpperCase: "DEMO10" } }],
    ["a missing coupon", { ...REQUEST, couponCode: undefined }],
    ["an enormous coupon", { ...REQUEST, couponCode: "x".repeat(10_000) }],
    ["no customer", { ...REQUEST, customer: undefined }],
    ["a customer string", { ...REQUEST, customer: "Jamie" }],
    ["a numeric name", { ...REQUEST, customer: { ...CUSTOMER, name: 42 } }],
    ["an enormous name", { ...REQUEST, customer: { ...CUSTOMER, name: "x".repeat(10_000) } }],
    ["no billing address", { ...REQUEST, customer: { ...CUSTOMER, billingAddress: null } }],
  ];

  it.each(cases)("returns an error and stores nothing for %s", async (_label, input) => {
    const result = await post(input);
    expect(result).toEqual({ ok: false, error: expect.stringMatching(/\S/) });
    expect(storedOrders()).toEqual([]);
  });

  it("refuses a filled honeypot with the neutral retry message", async () => {
    const result = await post({ ...REQUEST, customer: { ...CUSTOMER, [HONEYPOT_FIELD]: "http://spam.example" } });
    expect(result).toEqual({ ok: false, error: HONEYPOT_ERROR });
    expect(storedOrders()).toEqual([]);
  });

  it("returns an error instead of throwing when the order cannot be saved", async () => {
    // A file where the data directory should be: every write fails.
    const blocked = join(dir, "not-a-directory");
    writeFileSync(blocked, "");
    process.env.ORDERS_DATA_DIR = blocked;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await post(REQUEST);
    expect(result).toEqual({ ok: false, error: expect.stringMatching(/\S/) });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
