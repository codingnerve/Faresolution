import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FulfillmentControl } from "@/components/admin/FulfillmentControl";
import { OrdersTable } from "@/components/admin/OrdersTable";
import { PaymentResolutionControl } from "@/components/admin/PaymentResolutionControl";
import type { CreateOrderInput } from "@/lib/orders/store";
import type { Order, PaymentOutcome } from "@/lib/orders/types";

const auth = vi.hoisted(() => ({ signedIn: true }));

vi.mock("@/lib/admin/session", () => ({ isAdminAuthenticated: async () => auth.signedIn }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
}));

let dir: string;
beforeEach(() => {
  auth.signedIn = true;
  dir = mkdtempSync(join(tmpdir(), "admin-orders-"));
  process.env.ORDERS_DATA_DIR = dir;
  vi.resetModules();
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  delete process.env.ORDERS_DATA_DIR;
});

const load = async () => ({
  list: await import("@/app/admin/(protected)/orders/page"),
  detail: await import("@/app/admin/(protected)/orders/[orderId]/page"),
  orderStore: (await import("@/lib/orders/store")).orderStore,
});
type Store = Awaited<ReturnType<typeof load>>["orderStore"];

function input(name: string, email: string): CreateOrderInput {
  return {
    customer: {
      name,
      email,
      phone: "+1 555 0100 0100",
      billingAddress: { line1: "1 Main St", city: "Springfield", state: "IL", postalCode: "62701", country: "US" },
    },
    items: [{ productSlug: "asana", productName: "Asana", unitPriceCents: 2000, quantity: 1 }],
    couponCode: null,
    subtotalCents: 2000,
    discountCents: 0,
    taxCents: 160,
    totalCents: 2160,
    paymentMethod: "paypal",
  };
}

async function seed(orderStore: Store, name: string, email: string, ...outcomes: PaymentOutcome[]): Promise<Order> {
  let order = await orderStore.createOrder(input(name, email));
  for (const [index, outcome] of outcomes.entries()) {
    const result = await orderStore.recordPaymentAttempt(
      order.id,
      {
        id: `${order.id}-${index}`,
        method: "paypal",
        outcome,
        transactionRef: `DEMO-PAYPAL-${outcome}-${index}`,
        processedAt: "2026-12-04T10:11:12.000Z",
      },
      ({ success: "demo_success", failure: "demo_failed", pending: "demo_pending" } as const)[outcome],
      outcome === "success" ? "processing" : "awaiting_payment",
    );
    if (result.outcome !== "ok") throw new Error(`setup failed: ${result.outcome}`);
    order = result.order;
  }
  return order;
}

/** Visible words only, one space between elements. */
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const render = async (page: Promise<React.ReactNode>) => renderToStaticMarkup(await page);

type Params = Record<string, string | string[] | undefined>;

async function listPage(searchParams: Params = {}) {
  const { list } = await load();
  return render(list.default({ params: Promise.resolve({}), searchParams: Promise.resolve(searchParams) }));
}

async function detailPage(orderId: string) {
  const { detail } = await load();
  return render(detail.default({ params: Promise.resolve({ orderId }), searchParams: Promise.resolve({}) }));
}

/** The markup without any `data-admin-only` block, matching each one's closing tag. */
function withoutAdminOnly(html: string): string {
  let rest = html;
  for (let start = rest.search(/<div [^>]*data-admin-only=""/); start >= 0; start = rest.search(/<div [^>]*data-admin-only=""/)) {
    const tags = /<(\/?)div\b[^>]*>/g;
    tags.lastIndex = start;
    let depth = 0;
    for (let tag = tags.exec(rest); tag; tag = tags.exec(rest)) {
      depth += tag[1] ? -1 : 1;
      if (depth === 0) break;
    }
    rest = rest.slice(0, start) + rest.slice(tags.lastIndex);
  }
  return rest;
}

/** A promise that records whether anything waited for it. */
function watched<T>(value: T) {
  const seen = { awaited: false };
  const promise = {
    then: (resolve: (value: T) => unknown) => {
      seen.awaited = true;
      return Promise.resolve(value).then(resolve);
    },
  } as unknown as Promise<T>;
  return { seen, promise };
}

describe("/admin/orders", () => {
  it("redirects a signed-out request before it reads the parameters or any order", async () => {
    auth.signedIn = false;
    const { list, orderStore } = await load();
    const read = vi.spyOn(orderStore, "listOrders");
    const { seen, promise } = watched({});
    await expect(list.default({ params: Promise.resolve({}), searchParams: promise })).rejects.toThrow(
      "REDIRECT /admin/login",
    );
    expect(seen.awaited).toBe(false);
    expect(read).not.toHaveBeenCalled();
  });

  it("lists every demo order, newest first, marked as test data", async () => {
    const { orderStore } = await load();
    const first = await seed(orderStore, "Jamie Lee", "jamie@example.com");
    const second = await seed(orderStore, "Alex Rivera", "alex@example.com", "success");
    const html = await listPage();
    expect(html).toMatch(/<h1 [^>]*>Demo orders<\/h1>/);
    expect(html).toContain("test data");
    expect(text(html)).toContain("2 demo orders");
    expect(html.indexOf(second.orderReference)).toBeLessThan(html.indexOf(first.orderReference));
  });

  it("filters by order reference, customer email and payment status", async () => {
    const { orderStore } = await load();
    const jamie = await seed(orderStore, "Jamie Lee", "jamie@example.com");
    const alex = await seed(orderStore, "Alex Rivera", "alex@example.com", "success");
    const shown = (html: string) => [jamie, alex].filter((order) => html.includes(order.orderReference));
    expect(shown(await listPage({ q: jamie.orderReference.toLowerCase() }))).toEqual([jamie]);
    expect(shown(await listPage({ q: "ALEX@example" }))).toEqual([alex]);
    expect(shown(await listPage({ status: "demo_success" }))).toEqual([alex]);
    expect(shown(await listPage({ status: "pending" }))).toEqual([jamie]);
    expect(shown(await listPage({ q: "alex", status: "pending" }))).toEqual([]);
  });

  it("filters pending payments, and searches by transaction reference", async () => {
    const { orderStore } = await load();
    const jamie = await seed(orderStore, "Jamie Lee", "jamie@example.com");
    const alex = await seed(orderStore, "Alex Rivera", "alex@example.com", "failure", "pending");
    const shown = (html: string) => [jamie, alex].filter((order) => html.includes(order.orderReference));
    expect(shown(await listPage({ status: "demo_pending" }))).toEqual([alex]);
    expect(shown(await listPage({ q: "demo-paypal-pending-1" }))).toEqual([alex]);
    expect(shown(await listPage({ q: "DEMO-PAYPAL-failure-0" }))).toEqual([alex]);
    expect(shown(await listPage({ q: "DEMO-PAYPAL-none" }))).toEqual([]);
  });

  it("offers the four payment statuses and says the search takes a transaction ID", async () => {
    const html = await listPage();
    const select = /<select [^>]*name="status"[^>]*>(.*?)<\/select>/.exec(html)![1];
    expect([...select.matchAll(/<option value="([^"]*)"[^>]*>([^<]*)</g)].map(([, value, label]) => [value, label])).toEqual([
      ["", "Any payment status"],
      ["demo_success", "Demo payment successful"],
      ["demo_failed", "Demo payment failed"],
      ["demo_pending", "Demo payment pending"],
      ["pending", "Awaiting payment"],
    ]);
    expect(text(html)).toContain("Reference, name, email or transaction ID");
  });

  it("includes the whole of both end days in a date range", async () => {
    const { orderStore } = await load();
    const order = await seed(orderStore, "Jamie Lee", "jamie@example.com");
    const day = order.createdAt.slice(0, 10);
    expect(await listPage({ dateFrom: day, dateTo: day })).toContain(order.orderReference);
    expect(await listPage({ dateTo: "2000-01-01" })).not.toContain(order.orderReference);
    expect(await listPage({ dateFrom: "2999-01-01" })).not.toContain(order.orderReference);
  });

  it("keeps the filters in a labelled GET form", async () => {
    const html = await listPage({ q: "alex", status: "demo_failed", dateFrom: "2026-12-01", dateTo: "2026-12-02" });
    expect(html).toMatch(/<form [^>]*method="get"[^>]*>|<form [^>]*action="\/admin\/orders"[^>]*>/);
    for (const name of ["q", "status", "dateFrom", "dateTo"]) {
      const control = new RegExp(`<(?:input|select) [^>]*id="([^"]+)"[^>]*name="${name}"`).exec(html);
      expect(control, name).not.toBeNull();
      expect(html).toContain(`<label for="${control![1]}"`);
    }
    expect(html).toContain('value="alex"');
    expect(html).toContain('value="2026-12-01"');
    expect(html).toContain('value="2026-12-02"');
    expect(html).toMatch(/<option value="demo_failed" selected="">/);
    expect(html).toContain("UTC");
    expect(html).toMatch(/<a [^>]*href="\/admin\/orders"[^>]*>Clear filters<\/a>/);
  });

  it("survives hostile parameters, saying what it ignored", async () => {
    const { orderStore } = await load();
    const order = await seed(orderStore, "Jamie Lee", "jamie@example.com");
    const html = await listPage({ q: ["jamie", "x"], status: "shipped", dateFrom: "yesterday", dateTo: ["", ""] });
    expect(html).toContain(order.orderReference);
    expect(text(html)).toContain("Ignored a filter that could not be read: payment status, from date.");
  });

  it("tells an empty store apart from filters that match nothing", async () => {
    expect(await listPage()).toContain("No demo orders yet");
    const { orderStore } = await load();
    await seed(orderStore, "Jamie Lee", "jamie@example.com");
    const none = await listPage({ q: "nobody" });
    expect(none).toContain("No demo orders match these filters");
    expect(none).not.toContain("<table");
  });
});

describe("/admin/orders/[orderId]", () => {
  it("redirects a signed-out request before it reads the id or the order", async () => {
    const { orderStore, detail } = await load();
    const order = await seed(orderStore, "Jamie Lee", "jamie@example.com");
    auth.signedIn = false;
    const read = vi.spyOn(orderStore, "getOrder");
    const { seen, promise } = watched({ orderId: order.id });
    await expect(detail.default({ params: promise, searchParams: Promise.resolve({}) })).rejects.toThrow(
      "REDIRECT /admin/login",
    );
    expect(seen.awaited).toBe(false);
    expect(read).not.toHaveBeenCalled();
  });

  it("is not found for an unknown order, and redirects first when signed out", async () => {
    await expect(detailPage("not-a-real-id")).rejects.toThrow("NOT_FOUND");
    auth.signedIn = false;
    await expect(detailPage("not-a-real-id")).rejects.toThrow("REDIRECT /admin/login");
  });

  it("names nothing about the order in its title", async () => {
    const { detail } = await load();
    expect(detail.metadata).toEqual({ title: "Demo order record" });
    expect(detail).not.toHaveProperty("generateMetadata");
  });

  it("shows the demo record, contact details, attempts and the fulfillment control", async () => {
    const { orderStore } = await load();
    const order = await seed(orderStore, "Jamie Lee", "jamie@example.com", "failure", "success");
    const html = await detailPage(order.id);
    const words = text(html);
    expect(words).toContain("Test transaction — demo payment, not a real charge");
    for (const detail of [order.orderReference, "Jamie Lee", "jamie@example.com", "+1 555 0100 0100", "1 Main St"]) {
      expect(words).toContain(detail);
    }
    expect(words).toContain("Demo payment attempts");
    expect(words).toContain("DEMO-PAYPAL-failure-0");
    expect(words).toContain("DEMO-PAYPAL-success-1");
    expect(words).toContain("2026-12-04 10:11 UTC");
    expect(words).toContain("Mark delivered");
    expect(words).toContain("Demo delivery: not yet marked delivered.");
  });

  it("prints only the record: marked for the print rule, with the admin extras left off", async () => {
    const { orderStore } = await load();
    const order = await seed(orderStore, "Jamie Lee", "jamie@example.com");
    const html = await detailPage(order.id);
    // The outermost element, so that it is a direct child of <main>.
    expect(html).toMatch(/^<div data-demo-record-page="">/);
    const printed = withoutAdminOnly(html);
    expect(printed).toContain("<article");
    for (const extra of ["<h1", "All demo orders", "Mark delivered", "Demo payment attempts", "555 0100"]) {
      expect(html).toContain(extra);
      expect(printed).not.toContain(extra);
    }
    const blocks = html.match(/<div [^>]*data-admin-only=""[^>]*>/g) ?? [];
    for (const block of blocks) expect(block).toContain("print:hidden");
  });

  it("offers to confirm or fail a pending payment, off the printout", async () => {
    const { orderStore } = await load();
    const order = await seed(orderStore, "Jamie Lee", "jamie@example.com", "pending");
    const html = await detailPage(order.id);
    expect(text(html)).toContain("Confirm as successful");
    expect(text(html)).toContain("Mark as failed");
    expect(text(html)).toContain("Payment pending confirmation");
    expect(text(html)).toContain("Outcome Demo pending");
    const printed = withoutAdminOnly(html);
    expect(printed).not.toContain("Confirm as successful");
    expect(printed).not.toContain("Mark as failed");
  });

  it.each(["", "success", "failure"] as const)("offers no resolution after '%s'", async (outcome) => {
    const { orderStore } = await load();
    const order = await seed(orderStore, "Jamie Lee", "jamie@example.com", ...(outcome ? [outcome] : []));
    const html = await detailPage(order.id);
    expect(html).not.toContain("Confirm as successful");
    expect(html).not.toContain("Mark as failed");
  });

  it("says when no payment has been attempted", async () => {
    const { orderStore } = await load();
    const order = await seed(orderStore, "Jamie Lee", "jamie@example.com");
    expect(text(await detailPage(order.id))).toContain("No demo payment has been attempted.");
  });
});

describe("the orders loading states", () => {
  it.each(["@/app/admin/(protected)/orders/loading", "@/app/admin/(protected)/orders/[orderId]/loading"])(
    "%s announces itself and shows no data",
    async (path) => {
      const { default: Loading } = path.endsWith("[orderId]/loading")
        ? await import("@/app/admin/(protected)/orders/[orderId]/loading")
        : await import("@/app/admin/(protected)/orders/loading");
      expect(renderToStaticMarkup(<Loading />)).toMatch(/<p role="status"[^>]*>Loading demo/);
    },
  );
});

const ORDER: Order = {
  ...input("Jamie Lee", "jamie@example.com"),
  id: "order-1",
  orderReference: "FR-ABC123-XY12",
  paymentStatus: "demo_success",
  paymentAttempts: [],
  fulfillmentStatus: "processing",
  confirmationPath: "/order-confirmation/order-1",
  createdAt: "2026-12-04T08:05:00.000Z",
  updatedAt: "2026-12-04T08:05:00.000Z",
};

describe("OrdersTable", () => {
  const table = (...orders: Order[]) => renderToStaticMarkup(<OrdersTable orders={orders} />);

  it("is a captioned table in its own labelled, focusable scroll region", () => {
    const html = table(ORDER);
    const region = /<div ([^>]*role="region"[^>]*)>/.exec(html)?.[1] ?? "";
    expect(region).toContain('tabindex="0"');
    expect(region).toMatch(/\brelative\b/);
    expect(region).toContain("overflow-x-auto");
    const labelledBy = /aria-labelledby="([^"]+)"/.exec(region)?.[1];
    expect(html).toMatch(new RegExp(`<caption id="${labelledBy}"[^>]*>Demo test orders`));
  });

  it("has a column header for each field and a row header for each order", () => {
    const html = table(ORDER, { ...ORDER, id: "order-2", orderReference: "FR-SECOND-0000" });
    const columns = [...html.matchAll(/<th [^>]*scope="col"[^>]*>(.*?)<\/th>/g)].map(([, cell]) => text(cell));
    expect(columns).toEqual([
      "Order reference",
      "Customer",
      "Date",
      "Method",
      "Payment status",
      "Transaction ID",
      "Demo total",
      "Fulfillment",
      "Details",
    ]);
    expect(html.match(/<th [^>]*scope="row"/g)).toHaveLength(2);
  });

  it("shows each order's values and links to it by a name of its own", () => {
    const html = table(ORDER);
    const words = text(html);
    for (const value of [
      "FR-ABC123-XY12",
      "Jamie Lee",
      "jamie@example.com",
      "2026-12-04 08:05 UTC",
      "PayPal (demo)",
      "Demo payment successful",
      "$21.60",
      "Processing",
    ]) {
      expect(words).toContain(value);
    }
    expect(html).toMatch(/<a [^>]*href="\/admin\/orders\/order-1"[^>]*>View<span class="sr-only"> demo order FR-ABC123-XY12<\/span><\/a>/);
    expect(html).not.toContain("555 0100");
  });

  it("colours the payment status", () => {
    const badge = (paymentStatus: Order["paymentStatus"]) =>
      /<span class="([^"]*)">(?:Demo payment|Awaiting payment)/.exec(table({ ...ORDER, paymentStatus }))?.[1] ?? "";
    expect(badge("demo_success")).toContain("text-success");
    expect(badge("demo_failed")).toContain("text-danger");
    expect(badge("demo_pending")).toContain("text-amber-ink");
    expect(badge("pending")).toContain("text-subtle");
  });

  it("shows the latest attempt's transaction ID, or that there is none", () => {
    const attempts = ["DEMO-PAYPAL-000000000001", "DEMO-PAYPAL-000000000002"].map((transactionRef) => ({
      id: transactionRef,
      method: "paypal" as const,
      outcome: "failure" as const,
      transactionRef,
      processedAt: "2026-12-04T08:05:00.000Z",
    }));
    const words = text(table({ ...ORDER, paymentAttempts: attempts }));
    expect(words).toContain("DEMO-PAYPAL-000000000002");
    expect(words).not.toContain("DEMO-PAYPAL-000000000001");
    expect(text(table(ORDER))).toContain("None yet");
  });
});

describe("FulfillmentControl", () => {
  const control = (props: Partial<Parameters<typeof FulfillmentControl>[0]> = {}) =>
    renderToStaticMarkup(<FulfillmentControl orderId="order-1" current="processing" paymentStatus="demo_success" {...props} />);
  const button = (html: string, name: string) => new RegExp(`<button [^>]*>${name}</button>`).exec(html)?.[0] ?? "";
  const DISABLED = / disabled=""/;

  it("offers processing and delivered for a paid order, from a labelled select", () => {
    const html = control();
    const id = /<select [^>]*id="([^"]+)"/.exec(html)?.[1];
    expect(html).toContain(`<label for="${id}"`);
    expect([...html.matchAll(/<option value="([^"]*)"/g)].map(([, value]) => value)).toEqual(["processing", "delivered"]);
    expect(html).toMatch(/<option value="processing" selected="">/);
    expect(button(html, "Save")).not.toBe("");
    expect(button(html, "Save")).not.toMatch(DISABLED);
    expect(button(html, "Mark delivered")).not.toMatch(DISABLED);
  });

  it("marks the one-click button unavailable once delivered, without dropping focus", () => {
    const html = control({ current: "delivered" });
    expect(button(html, "Mark delivered")).toContain('aria-disabled="true"');
    expect(html).toMatch(/<option value="delivered" selected="">/);
  });

  it.each(["pending", "demo_pending", "demo_failed"] as const)("is disabled, and says why, while the payment is %s", (paymentStatus) => {
    const html = control({ paymentStatus, current: "awaiting_payment" });
    expect(button(html, "Save")).toMatch(DISABLED);
    expect(button(html, "Mark delivered")).toMatch(DISABLED);
    expect(html).toMatch(/<select [^>]*disabled=""/);
    expect(html).toMatch(/<option value="awaiting_payment" selected="">/);
    const reason = /<p id="([^"]+)"[^>]*>[^<]*once the demo payment has succeeded/.exec(html)?.[1];
    expect(button(html, "Save")).toContain(`aria-describedby="${reason}"`);
  });

  it("keeps a status region for the result", () => {
    expect(control()).toMatch(/role="status"/);
  });
});

describe("PaymentResolutionControl", () => {
  const control = (paymentStatus: Order["paymentStatus"]) =>
    renderToStaticMarkup(<PaymentResolutionControl orderId="order-1" paymentStatus={paymentStatus} />);

  it("offers both resolutions for a pending payment, with a status region", () => {
    const html = control("demo_pending");
    expect(html).toMatch(/<button [^>]*type="button"[^>]*>Confirm as successful<\/button>/);
    expect(html).toMatch(/<button [^>]*type="button"[^>]*>Mark as failed<\/button>/);
    expect(html).toMatch(/role="status"/);
    expect(text(html)).toContain("Nothing is charged or sent");
  });

  it.each(["pending", "demo_success", "demo_failed"] as const)("shows nothing while the payment is %s", (paymentStatus) => {
    expect(control(paymentStatus)).toBe("");
  });
});
