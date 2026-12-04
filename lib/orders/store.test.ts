import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createOrderStore } from "./store";

let dir: string;
let store: ReturnType<typeof createOrderStore>;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "fr-orders-"));
  store = createOrderStore(dir);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const CUSTOMER = {
  name: "Jamie Lee",
  email: "jamie@example.com",
  phone: "+1 555 0100",
  billingAddress: { line1: "1 Main St", city: "Springfield", state: "IL", postalCode: "62701", country: "US" },
};
const ITEMS = [{ productSlug: "hubspot-crm", productName: "HubSpot CRM", unitPriceCents: 2000, quantity: 1 }];

describe("order store", () => {
  it("creates an order as pending/awaiting_payment with a unique reference", async () => {
    const order = await store.createOrder({
      customer: CUSTOMER, items: ITEMS, couponCode: null,
      subtotalCents: 2000, discountCents: 0, taxCents: 160, totalCents: 2160, paymentMethod: "paypal",
    });
    expect(order.paymentStatus).toBe("pending");
    expect(order.fulfillmentStatus).toBe("awaiting_payment");
    expect(order.orderReference).toMatch(/^FR-/);
    expect(await store.getOrder(order.id)).toEqual(order);
  });

  it("returns null for an unknown order id", async () => {
    expect(await store.getOrder("nope")).toBeNull();
  });

  it("persists across store instances pointed at the same directory", async () => {
    const order = await store.createOrder({
      customer: CUSTOMER, items: ITEMS, couponCode: null,
      subtotalCents: 2000, discountCents: 0, taxCents: 160, totalCents: 2160, paymentMethod: "paypal",
    });
    const reopened = createOrderStore(dir);
    expect(await reopened.getOrder(order.id)).toEqual(order);
  });

  it("recordPaymentAttempt appends the attempt and updates status", async () => {
    const created = await store.createOrder({
      customer: CUSTOMER, items: ITEMS, couponCode: null,
      subtotalCents: 2000, discountCents: 0, taxCents: 160, totalCents: 2160, paymentMethod: "paypal",
    });
    const attempt = { id: "a1", method: "paypal" as const, outcome: "success" as const, transactionRef: "DEMO-PAYPAL-abc", processedAt: new Date().toISOString() };
    const updated = await store.recordPaymentAttempt(created.id, attempt, "demo_success", "processing");
    expect(updated?.paymentStatus).toBe("demo_success");
    expect(updated?.paymentAttempts).toEqual([attempt]);
  });

  it("updateFulfillmentStatus changes only that field", async () => {
    const created = await store.createOrder({
      customer: CUSTOMER, items: ITEMS, couponCode: null,
      subtotalCents: 2000, discountCents: 0, taxCents: 160, totalCents: 2160, paymentMethod: "razorpay",
    });
    const updated = await store.updateFulfillmentStatus(created.id, "delivered");
    expect(updated?.fulfillmentStatus).toBe("delivered");
    expect(updated?.paymentStatus).toBe("pending");
  });

  it("listOrders filters by paymentStatus and free-text query, newest first", async () => {
    const first = await store.createOrder({ customer: CUSTOMER, items: ITEMS, couponCode: null, subtotalCents: 2000, discountCents: 0, taxCents: 160, totalCents: 2160, paymentMethod: "paypal" });
    const second = await store.createOrder({ customer: { ...CUSTOMER, name: "Alex Rivera", email: "alex@example.com" }, items: ITEMS, couponCode: null, subtotalCents: 2000, discountCents: 0, taxCents: 160, totalCents: 2160, paymentMethod: "paypal" });
    await store.recordPaymentAttempt(second.id, { id: "a2", method: "paypal", outcome: "success", transactionRef: "DEMO-PAYPAL-xyz", processedAt: new Date().toISOString() }, "demo_success", "processing");

    const all = await store.listOrders();
    expect(all.map((o) => o.id)).toEqual([second.id, first.id]);

    expect((await store.listOrders({ paymentStatus: "demo_success" })).map((o) => o.id)).toEqual([second.id]);
    expect((await store.listOrders({ query: "alex" })).map((o) => o.id)).toEqual([second.id]);
    expect((await store.listOrders({ query: first.orderReference })).map((o) => o.id)).toEqual([first.id]);
  });

  it("getOrderStats aggregates correctly", async () => {
    const a = await store.createOrder({ customer: CUSTOMER, items: ITEMS, couponCode: null, subtotalCents: 2000, discountCents: 0, taxCents: 160, totalCents: 2160, paymentMethod: "paypal" });
    const b = await store.createOrder({ customer: { ...CUSTOMER, email: "second@example.com" }, items: ITEMS, couponCode: null, subtotalCents: 2000, discountCents: 0, taxCents: 160, totalCents: 2160, paymentMethod: "razorpay" });
    await store.recordPaymentAttempt(a.id, { id: "a1", method: "paypal", outcome: "success", transactionRef: "r1", processedAt: new Date().toISOString() }, "demo_success", "processing");
    await store.recordPaymentAttempt(b.id, { id: "a2", method: "razorpay", outcome: "failure", transactionRef: "r2", processedAt: new Date().toISOString() }, "demo_failed", "awaiting_payment");

    const stats = await store.getOrderStats();
    expect(stats).toEqual({
      totalOrders: 2, totalCustomers: 2, successfulTransactions: 1, failedTransactions: 1, pendingOrders: 0, totalDemoSalesCents: 2160,
    });
  });

  it("listOrders includes an order on dateTo's whole day when dateTo is a bare date", async () => {
    const created = await store.createOrder({
      customer: CUSTOMER, items: ITEMS, couponCode: null,
      subtotalCents: 2000, discountCents: 0, taxCents: 160, totalCents: 2160, paymentMethod: "paypal",
    });
    const today = created.createdAt.slice(0, 10);
    expect((await store.listOrders({ dateTo: today })).map((o) => o.id)).toEqual([created.id]);
  });

  it("writes made from concurrent calls are not lost", async () => {
    await Promise.all(
      Array.from({ length: 10 }, () =>
        store.createOrder({ customer: CUSTOMER, items: ITEMS, couponCode: null, subtotalCents: 2000, discountCents: 0, taxCents: 160, totalCents: 2160, paymentMethod: "paypal" }),
      ),
    );
    expect((await store.listOrders()).length).toBe(10);
  });

  it("never appends to an order that already succeeded, even when attempts arrive concurrently", async () => {
    const created = await store.createOrder({ customer: CUSTOMER, items: ITEMS, couponCode: null, subtotalCents: 2000, discountCents: 0, taxCents: 160, totalCents: 2160, paymentMethod: "paypal" });
    const attempt = (id: string) => ({ id, method: "paypal" as const, outcome: "success" as const, transactionRef: id, processedAt: new Date().toISOString() });
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) => store.recordPaymentAttempt(created.id, attempt(`a${i}`), "demo_success", "processing")),
    );
    const stored = await store.getOrder(created.id);
    expect(stored?.paymentAttempts.map((a) => a.id)).toEqual(["a0"]);
    for (const result of results) expect(result).toEqual(stored);

    // A late failure changes nothing either.
    const late = await store.recordPaymentAttempt(created.id, { ...attempt("late"), outcome: "failure" }, "demo_failed", "awaiting_payment");
    expect(late).toEqual(stored);
    expect(await store.getOrder(created.id)).toEqual(stored);
  });
});
