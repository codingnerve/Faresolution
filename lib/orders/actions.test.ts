import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getProduct } from "@/lib/data";
import { MAX_ORDER_LINES, MAX_PAYMENT_ATTEMPTS, PAYMENT_LIMIT_MESSAGE } from "@/lib/orders/limits";
import { computeOrderTotals, demoUnitPriceCents } from "@/lib/orders/pricing";
import type { Order } from "@/lib/orders/types";
import { CARD_NUMBER_ERROR, HONEYPOT_ERROR, HONEYPOT_FIELD } from "@/lib/validation";
import type {
  createOrderAction as CreateOrderAction,
  payOrderAction as PayOrderAction,
  resolvePaymentAction as ResolvePaymentAction,
  updateFulfillmentStatusAction as UpdateFulfillmentStatusAction,
} from "./actions";

// The session reads request cookies, which a module test has none of: signed in unless a test says otherwise.
vi.mock("@/lib/admin/session", () => ({ isAdminAuthenticated: vi.fn().mockResolvedValue(true) }));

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

  it("accepts a test card order", async () => {
    const { createOrderAction } = await import("./actions");
    const result = await createOrderAction({
      items: [{ slug: "hubspot-crm", quantity: 1 }], couponCode: null, customer: CUSTOMER, paymentMethod: "card",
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

  it("marks the items charged at a sample price, whatever the client says", async () => {
    await post({
      ...REQUEST,
      items: [
        { slug: "hubspot-crm", quantity: 1, samplePrice: true },
        { slug: "outreach", quantity: 1, samplePrice: false },
        { slug: "n8n", quantity: 1 },
      ],
    });
    const [order] = storedOrders();
    expect(order.items.map((item) => [item.productSlug, item.samplePrice])).toEqual([
      ["hubspot-crm", undefined],
      ["outreach", true],
      ["n8n", true],
    ]);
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

  it.each(["name", "email", "phone", "line1", "line2", "city", "state", "postalCode", "country"])(
    "refuses a card number in the customer's %s, storing, logging and echoing nothing of it",
    async (field) => {
      const logs = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
        vi.spyOn(console, level).mockImplementation(() => {}),
      );
      const card = "4242 4242 4242 4242";
      const customer = ["name", "email", "phone"].includes(field)
        ? { ...CUSTOMER, [field]: card }
        : { ...CUSTOMER, billingAddress: { ...CUSTOMER.billingAddress, [field]: card } };
      const result = await post({ ...REQUEST, customer });
      const logged = logs.flatMap((log) => log.mock.calls);
      logs.forEach((log) => log.mockRestore());
      expect(result).toEqual({ ok: false, error: CARD_NUMBER_ERROR });
      expect(logged).toEqual([]);
      expect(existsSync(ordersFile())).toBe(false);
    },
  );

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

describe("payOrderAction", () => {
  it("records a successful simulated payment and advances fulfillment to processing", async () => {
    const { createOrderAction, payOrderAction } = await import("./actions");
    const created = await createOrderAction({ items: [{ slug: "hubspot-crm", quantity: 1 }], couponCode: null, customer: CUSTOMER, paymentMethod: "paypal" });
    if (!created.ok) throw new Error("setup failed");
    const result = await payOrderAction({ orderId: created.orderId, requestedOutcome: "success" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.order.paymentStatus).toBe("demo_success");
      expect(result.order.fulfillmentStatus).toBe("processing");
      expect(result.order.paymentAttempts).toHaveLength(1);
    }
  });

  it("records a failed simulated payment without advancing fulfillment", async () => {
    const { createOrderAction, payOrderAction } = await import("./actions");
    const created = await createOrderAction({ items: [{ slug: "hubspot-crm", quantity: 1 }], couponCode: null, customer: CUSTOMER, paymentMethod: "razorpay" });
    if (!created.ok) throw new Error("setup failed");
    const result = await payOrderAction({ orderId: created.orderId, requestedOutcome: "failure" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.order.paymentStatus).toBe("demo_failed");
      expect(result.order.fulfillmentStatus).toBe("awaiting_payment");
    }
  });

  it("is idempotent for an order that already succeeded (does not append a second attempt)", async () => {
    const { createOrderAction, payOrderAction } = await import("./actions");
    const created = await createOrderAction({ items: [{ slug: "hubspot-crm", quantity: 1 }], couponCode: null, customer: CUSTOMER, paymentMethod: "paypal" });
    if (!created.ok) throw new Error("setup failed");
    await payOrderAction({ orderId: created.orderId, requestedOutcome: "success" });
    const second = await payOrderAction({ orderId: created.orderId, requestedOutcome: "failure" });
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.order.paymentStatus).toBe("demo_success");
      expect(second.order.paymentAttempts).toHaveLength(1);
    }
  });

  it("returns ok: false for an unknown order id", async () => {
    const { payOrderAction } = await import("./actions");
    const result = await payOrderAction({ orderId: "not-a-real-id", requestedOutcome: "success" });
    expect(result.ok).toBe(false);
  });

  it("an env-forced outcome overrides the requested outcome end-to-end", async () => {
    const { createOrderAction, payOrderAction } = await import("./actions");
    const created = await createOrderAction({ items: [{ slug: "hubspot-crm", quantity: 1 }], couponCode: null, customer: CUSTOMER, paymentMethod: "paypal" });
    if (!created.ok) throw new Error("setup failed");
    process.env.DEMO_PAYMENT_FORCE_OUTCOME = "failure";
    try {
      const result = await payOrderAction({ orderId: created.orderId, requestedOutcome: "success" });
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.order.paymentStatus).toBe("demo_failed");
    } finally {
      delete process.env.DEMO_PAYMENT_FORCE_OUTCOME;
    }
  });
});

/** A fresh pending order, made through the real checkout action. */
async function pendingOrderId(): Promise<string> {
  const { createOrderAction } = await import("./actions");
  const created = await createOrderAction(REQUEST);
  if (!created.ok) throw new Error("setup failed");
  return created.orderId;
}

/** Calls the pay action the way a hand-written POST could: with anything at all. */
async function pay(input: unknown) {
  const { payOrderAction } = await import("./actions");
  return payOrderAction(input as Parameters<typeof PayOrderAction>[0]);
}

describe("payOrderAction: what is persisted and returned", () => {
  it("builds the attempt on the server, ignoring anything else the client sends", async () => {
    const orderId = await pendingOrderId();
    await pay({
      orderId,
      requestedOutcome: "failure",
      paymentStatus: "demo_success",
      fulfillmentStatus: "delivered",
      method: "paypal",
      transactionRef: "FORGED",
      totalCents: 1,
      cardNumber: "4111111111111111",
    });
    const [order] = storedOrders();
    expect(order.paymentStatus).toBe("demo_failed");
    expect(order.fulfillmentStatus).toBe("awaiting_payment");
    expect(order.totalCents).toBeGreaterThan(1);
    expect(order.paymentAttempts).toEqual([
      {
        id: expect.stringMatching(/\S/),
        method: "razorpay",
        outcome: "failure",
        transactionRef: expect.stringMatching(/^DEMO-RAZORPAY-[0-9a-f]{12}$/),
        processedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      },
    ]);
    expect(readFileSync(ordersFile(), "utf8")).not.toMatch(/FORGED|4111111111111111/);
  });

  it("returns no customer details to the browser, and keeps them in the store", async () => {
    const orderId = await pendingOrderId();
    const first = await pay({ orderId, requestedOutcome: "success" });
    const again = await pay({ orderId, requestedOutcome: "success" });
    for (const result of [first, again]) {
      expect(result.ok).toBe(true);
      const sent = JSON.stringify(result);
      for (const detail of [CUSTOMER.name, CUSTOMER.email, CUSTOMER.phone, CUSTOMER.billingAddress.line1, CUSTOMER.billingAddress.postalCode]) {
        expect(sent).not.toContain(detail);
      }
    }
    expect(storedOrders()[0].customer).toEqual(CUSTOMER);
  });

  it("allows a retry after a failure, keeping both attempts", async () => {
    const orderId = await pendingOrderId();
    await pay({ orderId, requestedOutcome: "failure" });
    await pay({ orderId, requestedOutcome: "success" });
    const [order] = storedOrders();
    expect(order.paymentAttempts.map((attempt) => attempt.outcome)).toEqual(["failure", "success"]);
    expect(order).toMatchObject({ paymentStatus: "demo_success", fulfillmentStatus: "processing" });
  });

  it("does not move a delivered order back to processing when paid again", async () => {
    const orderId = await pendingOrderId();
    await pay({ orderId, requestedOutcome: "success" });
    const { orderStore } = await import("./store");
    await orderStore.updateFulfillmentStatus(orderId, "delivered");
    const result = await pay({ orderId, requestedOutcome: "success" });
    expect(result.ok).toBe(true);
    expect(storedOrders()[0]).toMatchObject({ fulfillmentStatus: "delivered" });
    expect(storedOrders()[0].paymentAttempts).toHaveLength(1);
  });

  it("records exactly one successful attempt when success requests arrive concurrently", async () => {
    const orderId = await pendingOrderId();
    const results = await Promise.all(Array.from({ length: 8 }, () => pay({ orderId, requestedOutcome: "success" })));
    const [order] = storedOrders();
    expect(order.paymentAttempts.filter((attempt) => attempt.outcome === "success")).toHaveLength(1);
    expect(order.paymentAttempts).toHaveLength(1);
    for (const result of results) {
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.order.paymentStatus).toBe("demo_success");
        expect(result.order.paymentAttempts).toEqual(order.paymentAttempts);
      }
    }
  });

  it("returns an error instead of throwing when the order cannot be read", async () => {
    writeFileSync(ordersFile(), "not json");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await pay({ orderId: "anything", requestedOutcome: "success" });
    expect(result).toEqual({ ok: false, error: expect.stringMatching(/\S/) });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe("payOrderAction: the attempt limit", () => {
  async function failedTimes(failures: number): Promise<string> {
    const orderId = await pendingOrderId();
    for (let i = 0; i < failures; i += 1) expect((await pay({ orderId, requestedOutcome: "failure" })).ok).toBe(true);
    return orderId;
  }

  it.each(["failure", "success"] as const)("refuses an 11th payment (%s) and says to start a new order", async (requestedOutcome) => {
    const orderId = await failedTimes(MAX_PAYMENT_ATTEMPTS);
    const before = readFileSync(ordersFile(), "utf8");
    expect(await pay({ orderId, requestedOutcome })).toEqual({ ok: false, error: PAYMENT_LIMIT_MESSAGE });
    expect(readFileSync(ordersFile(), "utf8")).toBe(before);
  });

  it("still answers a succeeded order that used every attempt", async () => {
    const orderId = await failedTimes(MAX_PAYMENT_ATTEMPTS - 1);
    await pay({ orderId, requestedOutcome: "success" });
    const again = await pay({ orderId, requestedOutcome: "failure" });
    expect(again).toMatchObject({ ok: true, order: { paymentStatus: "demo_success" } });
    expect(storedOrders()[0].paymentAttempts).toHaveLength(MAX_PAYMENT_ATTEMPTS);
  });

  it("holds the limit when payments arrive together at the boundary", async () => {
    const orderId = await failedTimes(MAX_PAYMENT_ATTEMPTS - 1);
    const results = await Promise.all(Array.from({ length: 6 }, () => pay({ orderId, requestedOutcome: "failure" })));
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    for (const result of results.filter((r) => !r.ok)) expect(result).toEqual({ ok: false, error: PAYMENT_LIMIT_MESSAGE });
    expect(storedOrders()[0].paymentAttempts).toHaveLength(MAX_PAYMENT_ATTEMPTS);
  });
});

describe("order actions: what reaches the server log", () => {
  /** Everything passed to console.error, as the log would print it. */
  async function logged(run: () => Promise<unknown>): Promise<string> {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await run();
      expect(log).toHaveBeenCalledTimes(1);
      return log.mock.calls.flat().map((value) => inspect(value, { depth: 5 })).join(" ");
    } finally {
      log.mockRestore();
    }
  }

  // JSON.parse quotes the text it choked on.
  const corrupt = () => writeFileSync(ordersFile(), '[{"email": jamie@example.com}]');

  it.each([
    ["createOrderAction", () => post(REQUEST)],
    ["payOrderAction", () => pay({ orderId: "anything", requestedOutcome: "success" })],
    ["updateFulfillmentStatusAction", () => fulfil({ orderId: "anything", status: "delivered" })],
    ["resolvePaymentAction", () => resolve({ orderId: "anything", result: "success" })],
  ])("%s quotes nothing from a corrupt order file", async (action, run) => {
    corrupt();
    const output = await logged(run);
    expect(output).toContain(action);
    expect(output).toContain("OrderFileError");
    expect(output).toContain("ORDER_FILE_CORRUPT");
    expect(output).not.toMatch(/jamie|example\.com/);
  });

  it.each([
    ["createOrderAction", "createOrder", () => post(REQUEST)],
    ["payOrderAction", "getOrder", () => pay({ orderId: "anything", requestedOutcome: "success" })],
    ["updateFulfillmentStatusAction", "updatePaidOrderFulfillment", () => fulfil({ orderId: "anything", status: "delivered" })],
    ["resolvePaymentAction", "getOrder", () => resolve({ orderId: "anything", result: "success" })],
  ] as const)("%s logs only the name and code of whatever the store throws", async (action, method, run) => {
    await import("./actions");
    const { orderStore } = await import("./store");
    const error = Object.assign(new TypeError("bad row for jamie@example.com"), {
      code: "EBADROW",
      row: CUSTOMER,
      cause: new Error("1 Main St"),
    });
    vi.spyOn(orderStore, method).mockRejectedValueOnce(error);
    const output = await logged(run);
    expect(output).toContain(action);
    expect(output).toContain("TypeError");
    expect(output).toContain("EBADROW");
    expect(output).not.toMatch(/jamie|Main St|bad row/i);
  });
});

describe("payOrderAction: hostile input", () => {
  const cases: [string, (orderId: string) => unknown][] = [
    ["no argument", () => undefined],
    ["null", () => null],
    ["a string", (orderId) => orderId],
    ["an array", (orderId) => [orderId, "success"]],
    ["an empty object", () => ({})],
    ["no order id", () => ({ requestedOutcome: "success" })],
    ["a numeric order id", () => ({ orderId: 1, requestedOutcome: "success" })],
    ["an array order id", (orderId) => ({ orderId: [orderId], requestedOutcome: "success" })],
    ["an empty order id", () => ({ orderId: "", requestedOutcome: "success" })],
    ["an enormous order id", () => ({ orderId: "x".repeat(10_000), requestedOutcome: "success" })],
    ["a prototype order id", () => ({ orderId: "__proto__", requestedOutcome: "success" })],
    ["no outcome", (orderId) => ({ orderId })],
    ["a stored status as the outcome", (orderId) => ({ orderId, requestedOutcome: "demo_success" })],
    ["a differently cased outcome", (orderId) => ({ orderId, requestedOutcome: "SUCCESS" })],
    ["a boolean outcome", (orderId) => ({ orderId, requestedOutcome: true })],
    ["an object outcome", (orderId) => ({ orderId, requestedOutcome: { toString: "success" } })],
  ];

  it.each(cases)("refuses %s and records nothing", async (_label, input) => {
    const orderId = await pendingOrderId();
    const result = await pay(input(orderId));
    expect(result).toEqual({ ok: false, error: expect.stringMatching(/\S/) });
    expect(storedOrders()[0]).toMatchObject({ paymentStatus: "pending", paymentAttempts: [] });
  });

  it("refuses an unknown outcome even while an outcome is forced", async () => {
    const orderId = await pendingOrderId();
    process.env.DEMO_PAYMENT_FORCE_OUTCOME = "success";
    try {
      const result = await pay({ orderId, requestedOutcome: "free" });
      expect(result.ok).toBe(false);
      expect(storedOrders()[0].paymentAttempts).toEqual([]);
    } finally {
      delete process.env.DEMO_PAYMENT_FORCE_OUTCOME;
    }
  });
});

/** An order whose demo payment has succeeded: the only kind whose fulfillment can be changed. */
async function paidOrderId(): Promise<string> {
  const orderId = await pendingOrderId();
  const paid = await pay({ orderId, requestedOutcome: "success" });
  if (!paid.ok) throw new Error("setup failed");
  return orderId;
}

/** Calls the fulfillment action the way a hand-written POST could: with anything at all. */
async function fulfil(input: unknown) {
  const { updateFulfillmentStatusAction } = await import("./actions");
  return updateFulfillmentStatusAction(input as Parameters<typeof UpdateFulfillmentStatusAction>[0]);
}

/** Makes the next session check say no. Import in the same tick as "./actions": both are re-evaluated per test. */
async function signOutOnce() {
  const { isAdminAuthenticated } = await import("@/lib/admin/session");
  vi.mocked(isAdminAuthenticated).mockResolvedValueOnce(false);
}

describe("updateFulfillmentStatusAction", () => {
  it("marks a paid order delivered when the caller is authenticated", async () => {
    const orderId = await paidOrderId();
    expect(await fulfil({ orderId, status: "delivered" })).toEqual({ ok: true });
    expect(storedOrders()[0]).toMatchObject({ fulfillmentStatus: "delivered", paymentStatus: "demo_success" });
    expect(storedOrders()[0].paymentAttempts).toHaveLength(1);
  });

  it("lets a delivery marked by mistake go back to processing", async () => {
    const orderId = await paidOrderId();
    await fulfil({ orderId, status: "delivered" });
    expect(await fulfil({ orderId, status: "processing" })).toEqual({ ok: true });
    expect(storedOrders()[0].fulfillmentStatus).toBe("processing");
  });

  it("accepts the status an order already has without rewriting it", async () => {
    const orderId = await paidOrderId();
    await fulfil({ orderId, status: "delivered" });
    const before = readFileSync(ordersFile(), "utf8");
    expect(await fulfil({ orderId, status: "delivered" })).toEqual({ ok: true });
    expect(readFileSync(ordersFile(), "utf8")).toBe(before);
  });

  it("never sends a paid order back to awaiting payment", async () => {
    const orderId = await paidOrderId();
    const result = await fulfil({ orderId, status: "awaiting_payment" });
    expect(result).toEqual({ ok: false, error: expect.stringMatching(/awaiting payment/i) });
    expect(storedOrders()[0].fulfillmentStatus).toBe("processing");
  });

  it.each(["delivered", "processing"] as const)("refuses to mark an unpaid order %s", async (status) => {
    const orderId = await pendingOrderId();
    const result = await fulfil({ orderId, status });
    expect(result).toEqual({ ok: false, error: expect.stringMatching(/payment/i) });
    expect(storedOrders()[0]).toMatchObject({ paymentStatus: "pending", fulfillmentStatus: "awaiting_payment" });
  });

  it.each(["delivered", "processing"] as const)("refuses to mark a failed order %s", async (status) => {
    const orderId = await pendingOrderId();
    await pay({ orderId, requestedOutcome: "failure" });
    const result = await fulfil({ orderId, status });
    expect(result).toEqual({ ok: false, error: expect.stringMatching(/payment/i) });
    expect(storedOrders()[0]).toMatchObject({ paymentStatus: "demo_failed", fulfillmentStatus: "awaiting_payment" });
  });

  it("returns ok: false for an unknown order id", async () => {
    expect(await fulfil({ orderId: "not-a-real-id", status: "delivered" })).toEqual({
      ok: false,
      error: "Order not found.",
    });
  });

  it("rejects the update when the caller is not authenticated, without touching the order", async () => {
    const orderId = await paidOrderId();
    const { orderStore } = await import("./store");
    await signOutOnce();
    expect(await fulfil({ orderId, status: "delivered" })).toEqual({ ok: false, error: "Not authenticated." });
    expect((await orderStore.getOrder(orderId))?.fulfillmentStatus).toBe("processing");
  });

  it("checks the session before it looks at the input or the store", async () => {
    // An unreadable store: reaching it would give a different answer.
    writeFileSync(ordersFile(), "not json");
    for (const input of [undefined, { orderId: "anything", status: "delivered" }]) {
      await signOutOnce();
      expect(await fulfil(input)).toEqual({ ok: false, error: "Not authenticated." });
    }
  });

  const cases: [string, (orderId: string) => unknown][] = [
    ["no argument", () => undefined],
    ["null", () => null],
    ["a string", (orderId) => orderId],
    ["an array", (orderId) => [orderId, "delivered"]],
    ["an empty object", () => ({})],
    ["no order id", () => ({ status: "delivered" })],
    ["a numeric order id", () => ({ orderId: 1, status: "delivered" })],
    ["an array order id", (orderId) => ({ orderId: [orderId], status: "delivered" })],
    ["an empty order id", () => ({ orderId: "", status: "delivered" })],
    ["an enormous order id", () => ({ orderId: "x".repeat(10_000), status: "delivered" })],
    ["no status", (orderId) => ({ orderId })],
    ["an unknown status", (orderId) => ({ orderId, status: "shipped" })],
    ["a payment status", (orderId) => ({ orderId, status: "demo_success" })],
    ["a differently cased status", (orderId) => ({ orderId, status: "DELIVERED" })],
    ["a prototype status", (orderId) => ({ orderId, status: "__proto__" })],
    ["an array status", (orderId) => ({ orderId, status: ["delivered"] })],
    ["an object status", (orderId) => ({ orderId, status: { toString: "delivered" } })],
  ];

  it.each(cases)("refuses %s and writes nothing", async (_label, input) => {
    const orderId = await paidOrderId();
    const before = readFileSync(ordersFile(), "utf8");
    expect(await fulfil(input(orderId))).toEqual({ ok: false, error: expect.stringMatching(/\S/) });
    expect(readFileSync(ordersFile(), "utf8")).toBe(before);
  });

  it("changes only the fulfillment status, whatever else is posted", async () => {
    const orderId = await paidOrderId();
    const [before] = storedOrders();
    await fulfil({ orderId, status: "delivered", paymentStatus: "pending", totalCents: 0, customer: null });
    const [after] = storedOrders();
    expect(after).toEqual({ ...before, fulfillmentStatus: "delivered", updatedAt: after.updatedAt });
  });

  it("returns an error instead of throwing when the order cannot be read", async () => {
    writeFileSync(ordersFile(), "not json");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await fulfil({ orderId: "anything", status: "delivered" })).toEqual({
      ok: false,
      error: expect.stringMatching(/\S/),
    });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

/** An order whose demo payment was submitted and is waiting to be confirmed. */
async function waitingOrderId(): Promise<string> {
  const orderId = await pendingOrderId();
  const waiting = await pay({ orderId, requestedOutcome: "pending" });
  if (!waiting.ok) throw new Error("setup failed");
  return orderId;
}

/** Calls the resolve action the way a hand-written POST could: with anything at all. */
async function resolve(input: unknown) {
  const { resolvePaymentAction } = await import("./actions");
  return resolvePaymentAction(input as Parameters<typeof ResolvePaymentAction>[0]);
}

describe("payOrderAction: a pending payment", () => {
  it("records it with a mock transaction reference and does not start fulfillment", async () => {
    const orderId = await pendingOrderId();
    const result = await pay({ orderId, requestedOutcome: "pending" });
    expect(result).toMatchObject({ ok: true, order: { paymentStatus: "demo_pending", fulfillmentStatus: "awaiting_payment" } });
    expect(storedOrders()[0].paymentAttempts).toEqual([
      expect.objectContaining({ outcome: "pending", transactionRef: expect.stringMatching(/^DEMO-RAZORPAY-[0-9a-f]{12}$/) }),
    ]);
  });

  it.each(["success", "failure", "pending"] as const)("cannot be paid again by the customer (%s)", async (requestedOutcome) => {
    const orderId = await waitingOrderId();
    const before = readFileSync(ordersFile(), "utf8");
    const result = await pay({ orderId, requestedOutcome });
    expect(result).toMatchObject({ ok: true, order: { paymentStatus: "demo_pending", customer: { name: "", email: "" } } });
    expect(readFileSync(ordersFile(), "utf8")).toBe(before);
  });

  it("records one attempt when payments arrive together and the first is pending", async () => {
    const orderId = await pendingOrderId();
    const results = await Promise.all(Array.from({ length: 6 }, () => pay({ orderId, requestedOutcome: "pending" })));
    expect(storedOrders()[0].paymentAttempts).toHaveLength(1);
    for (const result of results) expect(result).toMatchObject({ ok: true, order: { paymentStatus: "demo_pending" } });
  });

  it("can be forced by the environment", async () => {
    const orderId = await pendingOrderId();
    process.env.DEMO_PAYMENT_FORCE_OUTCOME = "pending";
    try {
      expect(await pay({ orderId, requestedOutcome: "success" })).toMatchObject({ ok: true, order: { paymentStatus: "demo_pending" } });
    } finally {
      delete process.env.DEMO_PAYMENT_FORCE_OUTCOME;
    }
  });

  it("leaves fulfillment closed to the admin until it is resolved", async () => {
    const orderId = await waitingOrderId();
    expect(await fulfil({ orderId, status: "delivered" })).toEqual({ ok: false, error: expect.stringMatching(/payment/i) });
    expect(storedOrders()[0].fulfillmentStatus).toBe("awaiting_payment");
  });
});

describe("resolvePaymentAction", () => {
  it.each([
    ["success", "demo_success", "processing"],
    ["failure", "demo_failed", "awaiting_payment"],
  ] as const)("resolves a pending order as %s with a new mock transaction reference", async (result, paymentStatus, fulfillmentStatus) => {
    const orderId = await waitingOrderId();
    expect(await resolve({ orderId, result })).toEqual({ ok: true });
    const [order] = storedOrders();
    expect(order).toMatchObject({ paymentStatus, fulfillmentStatus });
    expect(order.paymentAttempts.map((attempt) => attempt.outcome)).toEqual(["pending", result]);
    const [first, second] = order.paymentAttempts;
    expect(second).toEqual({
      id: expect.stringMatching(/\S/),
      method: "razorpay",
      outcome: result,
      transactionRef: expect.stringMatching(/^DEMO-RAZORPAY-[0-9a-f]{12}$/),
      processedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    });
    expect(second.transactionRef).not.toBe(first.transactionRef);
    expect(second.id).not.toBe(first.id);
  });

  it("is not overridden by a forced payment outcome", async () => {
    const orderId = await waitingOrderId();
    process.env.DEMO_PAYMENT_FORCE_OUTCOME = "pending";
    try {
      expect(await resolve({ orderId, result: "success" })).toEqual({ ok: true });
      expect(storedOrders()[0].paymentStatus).toBe("demo_success");
    } finally {
      delete process.env.DEMO_PAYMENT_FORCE_OUTCOME;
    }
  });

  it("lets the customer try again after the admin fails a pending payment", async () => {
    const orderId = await waitingOrderId();
    await resolve({ orderId, result: "failure" });
    expect(await pay({ orderId, requestedOutcome: "success" })).toMatchObject({ ok: true, order: { paymentStatus: "demo_success" } });
    expect(storedOrders()[0].paymentAttempts).toHaveLength(3);
  });

  it("is not blocked by the customer's attempt limit", async () => {
    const orderId = await pendingOrderId();
    for (let i = 1; i < MAX_PAYMENT_ATTEMPTS; i += 1) await pay({ orderId, requestedOutcome: "failure" });
    await pay({ orderId, requestedOutcome: "pending" });
    expect(await resolve({ orderId, result: "success" })).toEqual({ ok: true });
    expect(storedOrders()[0].paymentAttempts).toHaveLength(MAX_PAYMENT_ATTEMPTS + 1);
  });

  it("resolves exactly once when requests arrive together", async () => {
    const orderId = await waitingOrderId();
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) => resolve({ orderId, result: i % 2 ? "failure" : "success" })),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    for (const result of results.filter((r) => !r.ok)) {
      expect(result).toEqual({ ok: false, error: expect.stringMatching(/pending/i) });
    }
    const [order] = storedOrders();
    expect(order.paymentAttempts).toHaveLength(2);
    const winner = order.paymentAttempts[1].outcome;
    expect(order.paymentStatus).toBe(winner === "success" ? "demo_success" : "demo_failed");
  });

  it.each([
    ["awaiting payment", pendingOrderId],
    ["successful", paidOrderId],
  ] as const)("refuses an order that is %s", async (_label, make) => {
    const orderId = await make();
    const before = readFileSync(ordersFile(), "utf8");
    expect(await resolve({ orderId, result: "failure" })).toEqual({ ok: false, error: expect.stringMatching(/pending/i) });
    expect(readFileSync(ordersFile(), "utf8")).toBe(before);
  });

  it("refuses a failed order", async () => {
    const orderId = await pendingOrderId();
    await pay({ orderId, requestedOutcome: "failure" });
    expect(await resolve({ orderId, result: "success" })).toEqual({ ok: false, error: expect.stringMatching(/pending/i) });
    expect(storedOrders()[0].paymentStatus).toBe("demo_failed");
  });

  it("returns ok: false for an unknown order id", async () => {
    expect(await resolve({ orderId: "not-a-real-id", result: "success" })).toEqual({ ok: false, error: "Order not found." });
  });

  it("rejects a caller who is not signed in, without touching the order", async () => {
    const orderId = await waitingOrderId();
    const before = readFileSync(ordersFile(), "utf8");
    await import("./actions");
    await signOutOnce();
    expect(await resolve({ orderId, result: "success" })).toEqual({ ok: false, error: "Not authenticated." });
    expect(readFileSync(ordersFile(), "utf8")).toBe(before);
  });

  it("checks the session before it looks at the input or the store", async () => {
    writeFileSync(ordersFile(), "not json");
    for (const input of [undefined, { orderId: "anything", result: "success" }]) {
      await import("./actions");
      await signOutOnce();
      expect(await resolve(input)).toEqual({ ok: false, error: "Not authenticated." });
    }
  });

  const cases: [string, (orderId: string) => unknown][] = [
    ["no argument", () => undefined],
    ["null", () => null],
    ["a string", (orderId) => orderId],
    ["an array", (orderId) => [orderId, "success"]],
    ["an empty object", () => ({})],
    ["no order id", () => ({ result: "success" })],
    ["an array order id", (orderId) => ({ orderId: [orderId], result: "success" })],
    ["an enormous order id", () => ({ orderId: "x".repeat(10_000), result: "success" })],
    ["no result", (orderId) => ({ orderId })],
    ["a pending result", (orderId) => ({ orderId, result: "pending" })],
    ["a stored status as the result", (orderId) => ({ orderId, result: "demo_success" })],
    ["a differently cased result", (orderId) => ({ orderId, result: "SUCCESS" })],
    ["an object result", (orderId) => ({ orderId, result: { toString: "success" } })],
  ];

  it.each(cases)("refuses %s and writes nothing", async (_label, input) => {
    const orderId = await waitingOrderId();
    const before = readFileSync(ordersFile(), "utf8");
    expect(await resolve(input(orderId))).toEqual({ ok: false, error: expect.stringMatching(/\S/) });
    expect(readFileSync(ordersFile(), "utf8")).toBe(before);
  });

  it("returns an error instead of throwing when the order cannot be read", async () => {
    writeFileSync(ordersFile(), "not json");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await resolve({ orderId: "anything", result: "success" })).toEqual({ ok: false, error: expect.stringMatching(/\S/) });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
