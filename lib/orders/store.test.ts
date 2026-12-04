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
    expect(updated).toMatchObject({ outcome: "ok", order: { paymentStatus: "demo_success", paymentAttempts: [attempt] } });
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
    for (const result of results) expect(result).toEqual({ outcome: "ok", order: stored });

    // A late failure changes nothing either.
    const late = await store.recordPaymentAttempt(created.id, { ...attempt("late"), outcome: "failure" }, "demo_failed", "awaiting_payment");
    expect(late).toEqual({ outcome: "ok", order: stored });
    expect(await store.getOrder(created.id)).toEqual(stored);
  });

  const newOrder = () =>
    store.createOrder({ customer: CUSTOMER, items: ITEMS, couponCode: null, subtotalCents: 2000, discountCents: 0, taxCents: 160, totalCents: 2160, paymentMethod: "paypal" });
  const pay = (id: string, outcome: "success" | "failure") =>
    store.recordPaymentAttempt(
      id,
      { id: outcome, method: "paypal", outcome, transactionRef: "r", processedAt: new Date().toISOString() },
      outcome === "success" ? "demo_success" : "demo_failed",
      outcome === "success" ? "processing" : "awaiting_payment",
    );

  it("updatePaidOrderFulfillment updates a paid order only", async () => {
    const order = await newOrder();
    expect(await store.updatePaidOrderFulfillment(order.id, "delivered")).toEqual({ outcome: "not-paid" });
    await pay(order.id, "failure");
    expect(await store.updatePaidOrderFulfillment(order.id, "delivered")).toEqual({ outcome: "not-paid" });
    expect((await store.getOrder(order.id))?.fulfillmentStatus).toBe("awaiting_payment");

    await pay(order.id, "success");
    const result = await store.updatePaidOrderFulfillment(order.id, "delivered");
    expect(result).toEqual({ outcome: "updated", order: await store.getOrder(order.id) });
    expect((await store.getOrder(order.id))?.fulfillmentStatus).toBe("delivered");
    expect(await store.updatePaidOrderFulfillment("nope", "delivered")).toEqual({ outcome: "not-found" });
  });

  it("updatePaidOrderFulfillment decides under the write lock, in turn with payments", async () => {
    const order = await newOrder();
    // Queued before the payment: still unpaid when its turn comes. Queued after it: paid.
    const [early, , late] = await Promise.all([
      store.updatePaidOrderFulfillment(order.id, "delivered"),
      pay(order.id, "success"),
      store.updatePaidOrderFulfillment(order.id, "delivered"),
    ]);
    expect(early.outcome).toBe("not-paid");
    expect(late.outcome).toBe("updated");
    const stored = await store.getOrder(order.id);
    expect(stored).toMatchObject({ paymentStatus: "demo_success", fulfillmentStatus: "delivered" });
    expect(stored?.paymentAttempts).toHaveLength(1);
  });
});
