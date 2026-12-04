/**
 * The bounds that keep the public demo's one JSON file small: a cap on stored
 * orders and a cap on payment attempts per order.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MAX_PAYMENT_ATTEMPTS, MAX_STORED_ORDERS } from "./limits";
import { createOrderStore, type CreateOrderInput } from "./store";
import type { Order, PaymentAttempt, PaymentOutcome, PaymentStatus } from "./types";

let dir: string;
let store: ReturnType<typeof createOrderStore>;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "fr-orders-limits-"));
  store = createOrderStore(dir);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const INPUT: CreateOrderInput = {
  customer: {
    name: "Jamie Lee",
    email: "jamie@example.com",
    phone: "+1 555 0100",
    billingAddress: { line1: "1 Main St", city: "Springfield", state: "IL", postalCode: "62701", country: "US" },
  },
  items: [{ productSlug: "hubspot-crm", productName: "HubSpot CRM", unitPriceCents: 2000, quantity: 1 }],
  couponCode: null,
  subtotalCents: 2000,
  discountCents: 0,
  taxCents: 160,
  totalCents: 2160,
  paymentMethod: "paypal",
};

/** A stored order created `age` seconds after the start of 2026: a smaller number is older. */
function stored(id: string, age: number, paymentStatus: PaymentStatus): Order {
  const at = new Date(Date.UTC(2026, 0, 1, 0, 0, age)).toISOString();
  return {
    ...INPUT,
    id,
    orderReference: `FR-${id}`,
    paymentStatus,
    paymentAttempts: [],
    fulfillmentStatus: paymentStatus === "demo_success" ? "processing" : "awaiting_payment",
    confirmationPath: `/order-confirmation/${id}`,
    createdAt: at,
    updatedAt: at,
  };
}

/** `count` stored orders, ids `<prefix>0..`, oldest first, starting at `from`. */
const many = (prefix: string, count: number, from: number, paymentStatus: PaymentStatus) =>
  Array.from({ length: count }, (_, i) => stored(`${prefix}${i}`, from + i, paymentStatus));

const ordersFile = () => join(dir, "orders.json");
const seed = (orders: Order[]) => writeFileSync(ordersFile(), JSON.stringify(orders), "utf8");
const ids = () => (JSON.parse(readFileSync(ordersFile(), "utf8")) as Order[]).map((order) => order.id);

describe("stored order cap", () => {
  it("is 500 orders", () => {
    expect(MAX_STORED_ORDERS).toBe(500);
  });

  it("evicts nothing while the new order still fits", async () => {
    seed(many("p", MAX_STORED_ORDERS - 1, 0, "pending"));
    const order = await store.createOrder(INPUT);
    expect(ids()).toHaveLength(MAX_STORED_ORDERS);
    expect(ids()).toContain("p0");
    expect(ids()).toContain(order.id);
  });

  it("evicts the oldest order that is not a demo success, even if successes are older", async () => {
    seed([
      ...many("paid", 10, 0, "demo_success"),
      stored("failed-oldest", 100, "demo_failed"),
      stored("pending-next", 101, "pending"),
      ...many("p", MAX_STORED_ORDERS - 12, 200, "pending"),
    ]);
    const first = await store.createOrder(INPUT);
    expect(ids()).toHaveLength(MAX_STORED_ORDERS);
    expect(ids()).not.toContain("failed-oldest");
    expect(ids()).toContain("pending-next");
    expect(ids()).toContain("paid0");
    expect(ids()).toContain(first.id);

    await store.createOrder(INPUT);
    expect(ids()).not.toContain("pending-next");
    expect(ids()).toContain("paid0");
  });

  it("evicts a pending payment like any other order that has not succeeded", async () => {
    seed([...many("paid", 10, 0, "demo_success"), stored("waiting", 100, "demo_pending"), ...many("p", MAX_STORED_ORDERS - 11, 200, "pending")]);
    await store.createOrder(INPUT);
    expect(ids()).not.toContain("waiting");
    expect(ids()).toContain("paid0");
    expect(ids()).toContain("p0");
  });

  it("judges age by when an order was created, not by where it sits in the file", async () => {
    seed([...many("p", MAX_STORED_ORDERS - 1, 100, "pending"), stored("oldest", 1, "demo_failed")]);
    await store.createOrder(INPUT);
    expect(ids()).not.toContain("oldest");
    expect(ids()).toContain("p0");
  });

  it("evicts the oldest success once only successes remain, and never the order just created", async () => {
    // All newer than the real clock, so the new order also carries the oldest timestamp.
    seed(many("paid", MAX_STORED_ORDERS, 60 * 60 * 24 * 365 * 5, "demo_success"));
    const order = await store.createOrder(INPUT);
    expect(ids()).toHaveLength(MAX_STORED_ORDERS);
    expect(ids()).not.toContain("paid0");
    expect(ids()).toContain("paid1");
    expect(ids()).toContain(order.id);
    expect(await store.getOrder(order.id)).toEqual(order);
  });

  it("trims an already oversized file on the next create: every unpaid order first, then old successes", async () => {
    seed([...many("paid", 600, 0, "demo_success"), ...many("p", 30, 1000, "pending"), ...many("f", 20, 2000, "demo_failed")]);
    const order = await store.createOrder(INPUT);
    const kept = ids();
    expect(kept).toHaveLength(MAX_STORED_ORDERS);
    expect(kept.filter((id) => !id.startsWith("paid"))).toEqual([order.id]);
    // 499 successes stay beside the new order: the newest ones.
    expect(kept).not.toContain("paid100");
    expect(kept).toContain("paid101");
    expect(kept).toContain("paid599");
  });

  it("does not trim on reads or payments, only on create", async () => {
    seed(many("p", MAX_STORED_ORDERS + 5, 0, "pending"));
    await store.listOrders();
    await store.recordPaymentAttempt("p0", attempt("a", "failure"), "demo_failed", "awaiting_payment");
    expect(ids()).toHaveLength(MAX_STORED_ORDERS + 5);
  });

  it("holds the cap when creates arrive together at the boundary", async () => {
    seed(many("p", MAX_STORED_ORDERS - 1, 0, "pending"));
    const created = await Promise.all(Array.from({ length: 10 }, () => createOrderStore(dir).createOrder(INPUT)));
    const kept = ids();
    expect(kept).toHaveLength(MAX_STORED_ORDERS);
    for (const order of created) expect(kept).toContain(order.id);
    expect(kept).not.toContain("p8");
    expect(kept).toContain("p9");
  });
});

function attempt(id: string, outcome: PaymentOutcome): PaymentAttempt {
  return { id, method: "paypal", outcome, transactionRef: id, processedAt: "2026-12-04T00:00:00.000Z" };
}

const record = (id: string, attemptId: string, outcome: PaymentOutcome = "failure") =>
  store.recordPaymentAttempt(
    id,
    attempt(attemptId, outcome),
    outcome === "success" ? "demo_success" : "demo_failed",
    outcome === "success" ? "processing" : "awaiting_payment",
  );

/** A pending order with `failures` failed payments behind it. */
async function failedTimes(failures: number): Promise<string> {
  const { id } = await store.createOrder(INPUT);
  for (let i = 0; i < failures; i += 1) expect((await record(id, `a${i}`)).outcome).toBe("ok");
  return id;
}

describe("payment attempt cap", () => {
  it("is 10 attempts", () => {
    expect(MAX_PAYMENT_ATTEMPTS).toBe(10);
  });

  it.each(["failure", "success"] as const)("refuses an 11th attempt (%s) and writes nothing", async (outcome) => {
    const id = await failedTimes(MAX_PAYMENT_ATTEMPTS);
    const before = readFileSync(ordersFile(), "utf8");
    expect(await record(id, "extra", outcome)).toEqual({ outcome: "attempt-limit" });
    expect(readFileSync(ordersFile(), "utf8")).toBe(before);
  });

  it("allows the 10th attempt to succeed, after which the order stays idempotent", async () => {
    const id = await failedTimes(MAX_PAYMENT_ATTEMPTS - 1);
    expect(await record(id, "last", "success")).toMatchObject({ outcome: "ok", order: { paymentStatus: "demo_success" } });
    const paid = await store.getOrder(id);
    expect(paid?.paymentAttempts).toHaveLength(MAX_PAYMENT_ATTEMPTS);
    expect(await record(id, "again", "success")).toEqual({ outcome: "ok", order: paid });
    expect(await store.getOrder(id)).toEqual(paid);
  });

  it("lets exactly one of several concurrent attempts take the last place", async () => {
    const id = await failedTimes(MAX_PAYMENT_ATTEMPTS - 1);
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => record(id, `race${i}`)));
    expect(results.map((result) => result.outcome)).toEqual(["ok", ...Array(5).fill("attempt-limit")]);
    expect((await store.getOrder(id))?.paymentAttempts).toHaveLength(MAX_PAYMENT_ATTEMPTS);
  });

  it("does not stop a pending payment from being resolved after the last allowed attempt", async () => {
    const id = await failedTimes(MAX_PAYMENT_ATTEMPTS - 1);
    expect((await store.recordPaymentAttempt(id, attempt("last", "pending"), "demo_pending", "awaiting_payment")).outcome).toBe("ok");
    const waiting = await store.getOrder(id);
    expect(waiting?.paymentAttempts).toHaveLength(MAX_PAYMENT_ATTEMPTS);
    // The customer's further payment is answered with the order, not the limit.
    expect(await record(id, "again")).toEqual({ outcome: "ok", order: waiting });
    expect((await store.resolvePendingPayment(id, attempt("resolve", "failure"), "demo_failed")).outcome).toBe("resolved");
    expect((await store.getOrder(id))?.paymentAttempts).toHaveLength(MAX_PAYMENT_ATTEMPTS + 1);
    // And the cap still holds for the customer afterwards.
    expect(await record(id, "more")).toEqual({ outcome: "attempt-limit" });
  });

  it("answers not-found for an unknown order", async () => {
    expect(await record("nope", "a")).toEqual({ outcome: "not-found" });
  });
});
