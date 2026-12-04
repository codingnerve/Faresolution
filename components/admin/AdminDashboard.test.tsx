import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_STORED_ORDERS } from "@/lib/orders/limits";
import type { CreateOrderInput } from "@/lib/orders/store";
import type { PaymentOutcome } from "@/lib/orders/types";

const auth = vi.hoisted(() => ({ signedIn: true }));

vi.mock("@/lib/admin/session", () => ({ isAdminAuthenticated: async () => auth.signedIn }));
vi.mock("@/lib/admin/actions", () => ({ adminLogoutAction: async () => {} }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
}));

let dir: string;
beforeEach(() => {
  auth.signedIn = true;
  dir = mkdtempSync(join(tmpdir(), "admin-dashboard-"));
  process.env.ORDERS_DATA_DIR = dir;
  vi.resetModules();
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  delete process.env.ORDERS_DATA_DIR;
});

const load = async () => ({
  Page: (await import("@/app/admin/(protected)/page")).default,
  orderStore: (await import("@/lib/orders/store")).orderStore,
});

function input(email: string, totalCents: number): CreateOrderInput {
  return {
    customer: {
      name: "Jamie Lee",
      email,
      phone: "+1 555 0100 0100",
      billingAddress: { line1: "1 Main St", city: "Springfield", state: "IL", postalCode: "62701", country: "US" },
    },
    items: [{ productSlug: "asana", productName: "Asana", unitPriceCents: totalCents, quantity: 1 }],
    couponCode: null,
    subtotalCents: totalCents,
    discountCents: 0,
    taxCents: 0,
    totalCents,
    paymentMethod: "paypal",
  };
}

/** Creates one order and runs the given demo payments against it, in turn. */
async function seed(
  orderStore: Awaited<ReturnType<typeof load>>["orderStore"],
  email: string,
  totalCents: number,
  ...outcomes: PaymentOutcome[]
) {
  const { id } = await orderStore.createOrder(input(email, totalCents));
  for (const [index, outcome] of outcomes.entries()) {
    await orderStore.recordPaymentAttempt(
      id,
      { id: `${id}-${index}`, method: "paypal", outcome, transactionRef: "DEMO", processedAt: new Date().toISOString() },
      ({ success: "demo_success", failure: "demo_failed", pending: "demo_pending" } as const)[outcome],
      outcome === "success" ? "processing" : "awaiting_payment",
    );
  }
}

/** Tile label to tile value, as rendered. */
const tiles = (html: string) =>
  Object.fromEntries(
    [...html.matchAll(/<dt [^>]*>([^<]*)<\/dt><dd [^>]*>([^<]*)<\/dd>/g)].map(([, label, value]) => [label, value]),
  );

const render = async (Page: () => Promise<React.ReactNode>) => renderToStaticMarkup(await Page());

describe("admin dashboard", () => {
  it("redirects a signed-out request before reading any order data", async () => {
    auth.signedIn = false;
    const { Page, orderStore } = await load();
    const reads = [vi.spyOn(orderStore, "getOrderStats"), vi.spyOn(orderStore, "listOrders")];
    await expect(Page()).rejects.toThrow("REDIRECT /admin/login");
    for (const read of reads) expect(read).not.toHaveBeenCalled();
  });

  it("shows seven zeroes before any order exists", async () => {
    const { Page } = await load();
    expect(tiles(await render(Page))).toEqual({
      "Total demo orders": "0",
      "Total demo customers": "0",
      "Successful demo transactions": "0",
      "Failed demo orders": "0",
      "Demo orders awaiting payment": "0",
      "Pending demo payments": "0",
      "Total demo sales value": "$0.00",
    });
  });

  it("shows the store's figures: statuses by order, customers by email, sales from successes only", async () => {
    const { Page, orderStore } = await load();
    await seed(orderStore, "a@example.com", 123_456, "success");
    // Failed, then succeeded: a success, no longer a failure.
    await seed(orderStore, "A@example.com", 99, "failure", "success");
    // Two failed attempts on one order count once.
    await seed(orderStore, "b@example.com", 5_000, "failure", "failure");
    await seed(orderStore, "c@example.com", 7_000);
    await seed(orderStore, "c@example.com", 8_000);
    await seed(orderStore, "d@example.com", 9_000);
    await seed(orderStore, "d@example.com", 9_500, "pending");
    expect(tiles(await render(Page))).toEqual({
      "Total demo orders": "7",
      "Total demo customers": "4",
      "Successful demo transactions": "2",
      "Failed demo orders": "1",
      "Demo orders awaiting payment": "3",
      "Pending demo payments": "1",
      "Total demo sales value": "$1,235.55",
    });
  });

  it("says what is counted, that it is test data and never calls it revenue", async () => {
    const { Page } = await load();
    const html = await render(Page);
    expect(html).toMatch(/<h1 [^>]*>Demo order dashboard<\/h1>/);
    expect(html).toContain("test data");
    expect(html).toContain("whose latest demo payment failed");
    expect(html).toContain("Distinct email addresses");
    expect(html).toContain("No money was charged");
    expect(html).not.toMatch(/revenue|earnings|income/i);
  });

  it("does not present the figures as all-time, since old orders are dropped", async () => {
    const { Page } = await load();
    const html = await render(Page);
    expect(html).toContain("The demo orders currently kept, counted when this page loaded");
    expect(html).toContain(`at most ${MAX_STORED_ORDERS}`);
    expect(html).toContain("not all-time totals");
    expect(html).not.toContain("All orders saved");
    expect(html).not.toContain("Every test order");
    expect(html).not.toContain("across all demo orders");
  });

  it("says a successful retry only takes an order out of the failed count", async () => {
    const { Page } = await load();
    const html = await render(Page);
    expect(html).toContain("a successful retry takes the order out of this count");
    expect(html).not.toContain("removes the order");
  });
});

describe("protected admin layout", () => {
  it("frames the page in the admin shell for a signed-in admin", async () => {
    const { default: Layout } = await import("@/app/admin/(protected)/layout");
    const stream = await renderToReadableStream(<Layout>{<p>Page body</p>}</Layout>);
    await stream.allReady;
    const html = await new Response(stream).text();
    expect(html).toContain("Faresolution Admin (Demo)");
    expect(html).toContain("Log out");
    expect(html).toContain("Page body");
  });
});
