# Demo Checkout, Payment Simulation & Admin Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the static showcase's product pages into a working demo shopping flow — add to cart, checkout, a clearly-labelled DEMO PayPal/Razorpay payment simulation, a printable demo order confirmation, and an authenticated admin dashboard that lists and manages the resulting demo orders — without ever collecting real card/bank credentials or claiming a real payment occurred.

**Architecture:** Cart state lives client-side (localStorage, mirroring `lib/storage.ts`'s pattern). Checking out calls a Next.js Server Action that re-resolves prices from the catalogue (never trusts client-sent amounts), creates a `pending` order in a new server-side JSON file store (`lib/orders/store.ts`, atomic writes + an in-process mutex), and hands the browser to a payment-simulation page. A second Server Action resolves the simulated outcome — honouring a server-side env override before any client-requested scenario — writes the final `paymentStatus` and a demo transaction reference, and the browser lands on a printable, watermarked confirmation page. A small admin app (`/admin`, cookie-session gated) lists orders, shows stats, and lets staff mark orders delivered. Every customer-facing payment/confirmation surface carries an explicit, visible "TEST / DEMO — no real payment processed" notice, consistent with the rest of the site's `DemoDataNotice` honesty convention.

**Tech Stack:** Next.js 16 App Router (Server Actions, Route Segment default-dynamic rendering under `cacheComponents`), React 19, TypeScript, Zod + react-hook-form (existing pattern), Tailwind v4, `@tanstack/react-table` (already a dependency, reused for the admin order table), Vitest. No new npm dependencies. Persistence is a JSON file under `.data/` (gitignored), not a real database — acceptable for this explicitly-demo build, and swappable later.

**Spec:** The user's pasted "Complete E-Commerce Checkout & Admin Dashboard Implementation" spec (this conversation, 2026-12-03). Key non-negotiables carried from it: never collect/store real card numbers, CVVs, passwords or banking credentials; every demo transaction and confirmation stays clearly marked TEST/DEMO; the server (not the frontend) is authoritative for payment status; inputs are validated; admin routes are authenticated.

## Global Constraints

- Node.js 20.9+ / Next 16.4.6, App Router, TypeScript strict (`tsc --noEmit` must stay clean), ESLint flat config (`npm run lint`), Vitest (`npm test`), `npm run build` must succeed — all four are the project's existing gate (README "Checks").
- `cacheComponents: true` is on (`next.config.ts`): do not add a `runtime` export to any new route segment; data fetching is dynamic by default, so new pages need no `dynamic`/`revalidate` exports unless a task says otherwise.
- Never store a real card number, CVV, password, or bank account/routing number anywhere, in any form, even "for later real API integration." The payment panels collect no such fields at all — only a method choice and a demo "simulate success / simulate failure" control.
- Every page or document a customer or admin can see that resulted from the payment simulator must visibly say it is a TEST/DEMO transaction (banner text, not just a code comment). This is the single most important constraint in the spec and must not be dropped under time pressure.
- The server, never the client, decides and persists the final `paymentStatus` of an order. A Server Action may accept a client-proposed demo *scenario*, but it must independently run it through `lib/payments/simulate.ts`, which an env var can override; the client-sent value is never written to the store verbatim.
- Reuse existing primitives instead of inventing new ones: `components/ui/Button.tsx` (`Button`/`buttonClasses`), `Badge`, `Container`, `SectionHeader`, `EmptyState`, `components/forms/fields.tsx` (`Field`, `FormAlert`, `describedBy`, `inputClass`), `lib/utils.ts` (`cn`), `lib/products/price.ts` (`priceParts`), the `lib/storage.ts` read/write-JSON pattern, and `@tanstack/react-table` (already a dependency) for the admin table. Add no new npm dependency.
- The order store is a single JSON file guarded by an in-process async mutex: it is correct only when the app runs as one Node process. Document this in the README update (Task 13) so nobody later points pm2 at cluster mode for this app without revisiting the store.
- Money is always handled as integer cents in code (`unitPriceCents`, `subtotalCents`, ...); only display formatting converts to a currency string. No floating-point currency math.
- Follow the repo's honesty convention (`DemoDataNotice`, `SUBMISSION_NOTICE`): every new piece of UI that could be mistaken for a real commerce flow says plainly that it is a demo.

## Review Focus

- **Empty or over-limit cart at checkout.** A visitor who reaches `/checkout` with an empty cart (cleared in another tab, or a stale bookmark) must be redirected to `/cart` with an explanation, not shown a $0 order or a crash. Covered in Task 7's tests/steps.
- **Tampered or stale cart line items.** `createOrderAction` must re-validate every `{slug, quantity}` pair against the live catalogue (unknown slug, quantity ≤ 0, quantity > a sane cap, duplicate slugs) and recompute price itself — never trust a client-sent price or name. Covered in Task 7.
- **Re-submitting payment for an order that already succeeded or doesn't exist.** `payOrderAction` must be idempotent for an already-`demo_success` order (return the existing result rather than appending a second success) and must 404/early-return for an unknown `orderId`, instead of creating a duplicate "paid" state. Covered in Task 8.
- **Viewing a confirmation before payment finished.** `/order-confirmation/[orderId]` for an order still `pending` must not show a success page (nothing to confirm yet); it should redirect to the pay page. Covered in Task 9.
- **Admin routes reachable without a session.** Every `/admin/(protected)/*` page and every admin Server Action must independently re-verify the session server-side (not just hide a nav link), because a Server Action is a public POST endpoint regardless of what the UI shows. Covered in Tasks 10 and 12.

---

## File Structure

```
lib/
  orders/
    types.ts        Order, OrderItem, Customer, Address, PaymentAttempt, statuses
    pricing.ts       demo unit price derivation, discount code, tax, totals (pure)
    reference.ts     order reference + demo transaction reference generators (pure)
    store.ts         createOrderStore(baseDir) file-backed CRUD + stats (server-only)
    actions.ts       'use server': createOrderAction, payOrderAction, updateFulfillmentStatusAction
  payments/
    simulate.ts       simulatePayment(): the one place that decides demo success/failure
  cart/
    types.ts          CartEntry ({slug, quantity})
    catalog.ts        server-built slug -> {name, brandColor, logo, unitPriceCents} map
    store.ts           client localStorage cart list (mirrors lib/storage.ts's approach)
    useCart.ts          "use client" hook: store + catalog + pricing -> cart view model
  admin/
    session.ts         sign/verify/create/destroy the admin session cookie (server-only)
    actions.ts          'use server': adminLoginAction, adminLogoutAction
  validation.ts         + checkoutSchema, addressSchema, adminLoginSchema (existing file)

components/
  layout/
    CartCatalogProvider.tsx   context provider, mirrors SearchIndexProvider.tsx
  cart/
    CartLink.tsx               header cart icon + item-count badge (client)
    AddToCartButton.tsx         quantity stepper + add button (client)
    CartItemRow.tsx              one cart line (name, logo, qty controls, line total)
    CartSummary.tsx               subtotal/discount/tax/total breakdown, reused in /checkout
  checkout/
    CheckoutForm.tsx             customer + billing address + payment method (react-hook-form)
    PaymentPanel.tsx               PayPal-style / Razorpay-style demo panel + simulate controls
  orders/
    ConfirmationDocument.tsx     printable demo receipt; shared by the customer page and admin
  admin/
    AdminLoginForm.tsx
    AdminShell.tsx                admin nav + logout button, wraps protected pages
    StatTile.tsx
    OrdersTable.tsx                @tanstack/react-table order list
    FulfillmentControl.tsx          "Mark delivered" control (client, calls a Server Action)

app/
  cart/page.tsx
  checkout/page.tsx
  checkout/pay/[orderId]/page.tsx
  order-confirmation/[orderId]/page.tsx
  admin/login/page.tsx
  admin/(protected)/layout.tsx
  admin/(protected)/page.tsx                 dashboard overview, served at /admin
  admin/(protected)/orders/page.tsx            order list, served at /admin/orders
  admin/(protected)/orders/[orderId]/page.tsx   order detail, served at /admin/orders/[id]

Modified:
  app/layout.tsx                 wrap children in CartCatalogProvider
  components/layout/Header.tsx     add <CartLink />
  components/product/ProductHeader.tsx  primary CTA becomes Add to cart; Visit website demoted
  components/product/PriceGlance.tsx     primary CTA becomes Add to cart; Visit website demoted
  .gitignore                        add /.data
  README.md                           document the new env vars and the single-process constraint
```

---

### Task 1: Order & cart domain types, demo pricing math

**Files:**
- Create: `lib/orders/types.ts`
- Create: `lib/orders/pricing.ts`
- Create: `lib/orders/pricing.test.ts`
- Create: `lib/cart/types.ts`

**Interfaces:**
- Produces (used by every later task): `Address`, `Customer`, `OrderItem`, `PaymentMethod = "paypal" | "razorpay"`, `PaymentOutcome = "success" | "failure"`, `PaymentStatus = "pending" | "demo_success" | "demo_failed"`, `FulfillmentStatus = "awaiting_payment" | "processing" | "delivered"`, `PaymentAttempt`, `Order` (all in `lib/orders/types.ts`).
- Produces: `CartEntry = { slug: string; quantity: number }` (`lib/cart/types.ts`).
- Produces: `demoUnitPriceCents(product: Pick<Product, "pricing">): number`, `DEMO_FALLBACK_PRICE_CENTS = 4900`, `DEMO_COUPON_CODE = "DEMO10"`, `DEMO_DISCOUNT_RATE = 0.10`, `DEMO_TAX_RATE = 0.08`, `MAX_ITEM_QUANTITY = 20`, and `computeOrderTotals(items: { unitPriceCents: number; quantity: number }[], couponCode: string | null): { subtotalCents: number; discountCents: number; taxCents: number; totalCents: number; couponApplied: boolean }` (`lib/orders/pricing.ts`). Every later task that needs a price or a total imports these two functions/constants instead of re-deriving them.

- [ ] **Step 1: Write `Order` and friends in `lib/orders/types.ts`**

```ts
export interface Address {
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}
export interface Customer {
  name: string;
  email: string;
  phone: string;
  billingAddress: Address;
}
export interface OrderItem {
  productSlug: string;
  productName: string;
  unitPriceCents: number;
  quantity: number;
}
export type PaymentMethod = "paypal" | "razorpay";
export type PaymentOutcome = "success" | "failure";
export type PaymentStatus = "pending" | "demo_success" | "demo_failed";
export type FulfillmentStatus = "awaiting_payment" | "processing" | "delivered";
export interface PaymentAttempt {
  id: string;
  method: PaymentMethod;
  outcome: PaymentOutcome;
  transactionRef: string;
  processedAt: string; // ISO 8601
}
export interface Order {
  id: string;
  orderReference: string;
  customer: Customer;
  items: OrderItem[];
  couponCode: string | null;
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentAttempts: PaymentAttempt[];
  fulfillmentStatus: FulfillmentStatus;
  confirmationPath: string;
  createdAt: string;
  updatedAt: string;
}
```

No test file for plain type declarations (nothing to assert); `tsc --noEmit` is the check.

- [ ] **Step 2: Write `CartEntry` in `lib/cart/types.ts`**

```ts
export interface CartEntry {
  slug: string;
  quantity: number;
}
```

- [ ] **Step 3: Write the failing tests for `lib/orders/pricing.ts`**

```ts
import { describe, expect, it } from "vitest";
import { computeOrderTotals, demoUnitPriceCents, DEMO_COUPON_CODE, DEMO_FALLBACK_PRICE_CENTS } from "./pricing";

describe("demoUnitPriceCents", () => {
  it("parses a plain monthly seat price", () => {
    expect(demoUnitPriceCents({ pricing: { startingPrice: "$20/seat/mo" } as any })).toBe(2000);
  });
  it("parses a price with cents", () => {
    expect(demoUnitPriceCents({ pricing: { startingPrice: "$10.99/user/mo" } as any })).toBe(1099);
  });
  it("falls back to the flat demo price when there is no parseable amount", () => {
    expect(demoUnitPriceCents({ pricing: { startingPrice: null } as any })).toBe(DEMO_FALLBACK_PRICE_CENTS);
    expect(demoUnitPriceCents({ pricing: { startingPrice: "Free" } as any })).toBe(0);
  });
});

describe("computeOrderTotals", () => {
  it("sums subtotal with no coupon and no discount", () => {
    const totals = computeOrderTotals([{ unitPriceCents: 1000, quantity: 2 }], null);
    expect(totals).toEqual({ subtotalCents: 2000, discountCents: 0, taxCents: 160, totalCents: 2160, couponApplied: false });
  });
  it("applies the demo coupon case-insensitively", () => {
    const totals = computeOrderTotals([{ unitPriceCents: 1000, quantity: 1 }], "demo10");
    expect(totals.couponApplied).toBe(true);
    expect(totals.discountCents).toBe(100);
  });
  it("ignores an unknown coupon code", () => {
    const totals = computeOrderTotals([{ unitPriceCents: 1000, quantity: 1 }], "NOPE");
    expect(totals.couponApplied).toBe(false);
    expect(totals.discountCents).toBe(0);
  });
  it("rounds tax to the nearest cent", () => {
    const totals = computeOrderTotals([{ unitPriceCents: 999, quantity: 1 }], null);
    expect(totals.taxCents).toBe(Math.round(999 * DEMO_TAX_RATE));
  });
});
```

(`DEMO_TAX_RATE` needs importing in the test file too.)

- [ ] **Step 4: Run tests to verify they fail**

Run: `npx vitest run lib/orders/pricing.test.ts`
Expected: FAIL — `pricing.ts` has no exports yet.

- [ ] **Step 5: Implement `lib/orders/pricing.ts`**

`demoUnitPriceCents` reuses `priceParts` from `lib/products/price.ts` on `pricing.startingPrice`: strip the leading currency symbol and thousands separators from `parts.amount`, `Math.round(parseFloat(...) * 100)`; return `0` for `isFreePrice`, and `DEMO_FALLBACK_PRICE_CENTS` when nothing parses (`priceParts` returns `null`, or the amount has no leading digit). `computeOrderTotals` sums `unitPriceCents * quantity`, applies `DEMO_DISCOUNT_RATE` to the subtotal only when `couponCode?.trim().toUpperCase() === DEMO_COUPON_CODE`, taxes the discounted subtotal at `DEMO_TAX_RATE` with `Math.round`, and returns `totalCents = subtotal - discount + tax`.

- [ ] **Step 6: Run tests to verify they pass**

Run: `npx vitest run lib/orders/pricing.test.ts`
Expected: PASS

- [ ] **Step 7: Typecheck and commit**

Run: `npm run typecheck`

```bash
git add lib/orders/types.ts lib/orders/pricing.ts lib/orders/pricing.test.ts lib/cart/types.ts
git commit -m "feat(orders): add order/cart types and demo pricing math"
```

---

### Task 2: Reference generators and the payment simulator

**Files:**
- Create: `lib/orders/reference.ts`
- Create: `lib/orders/reference.test.ts`
- Create: `lib/payments/simulate.ts`
- Create: `lib/payments/simulate.test.ts`

**Interfaces:**
- Consumes: `PaymentMethod`, `PaymentOutcome` from `lib/orders/types.ts` (Task 1).
- Produces: `generateOrderReference(): string` (format `FR-XXXXXX-XXXX`, uppercase base36), `generateTransactionRef(method: PaymentMethod): string` (format `DEMO-PAYPAL-<12 hex>` / `DEMO-RAZORPAY-<12 hex>`) in `lib/orders/reference.ts`.
- Produces: `simulatePayment(input: { method: PaymentMethod; requestedOutcome: PaymentOutcome }): { outcome: PaymentOutcome; transactionRef: string; processedAt: string }` in `lib/payments/simulate.ts`. This is the only function later tasks may call to decide a payment's result — `payOrderAction` (Task 8) must not set `demo_success`/`demo_failed` any other way.

- [ ] **Step 1: Write the failing tests for `lib/orders/reference.ts`**

```ts
import { describe, expect, it } from "vitest";
import { generateOrderReference, generateTransactionRef } from "./reference";

describe("generateOrderReference", () => {
  it("matches FR-XXXXXX-XXXX and is unique across calls", () => {
    const a = generateOrderReference();
    const b = generateOrderReference();
    expect(a).toMatch(/^FR-[A-Z0-9]{6}-[A-Z0-9]{4}$/);
    expect(a).not.toBe(b);
  });
});

describe("generateTransactionRef", () => {
  it("prefixes by method and is unique across calls", () => {
    expect(generateTransactionRef("paypal")).toMatch(/^DEMO-PAYPAL-[0-9a-f]{12}$/);
    expect(generateTransactionRef("razorpay")).toMatch(/^DEMO-RAZORPAY-[0-9a-f]{12}$/);
    expect(generateTransactionRef("paypal")).not.toBe(generateTransactionRef("paypal"));
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run lib/orders/reference.test.ts`
Expected: FAIL (module not found)

- [ ] **Step 3: Implement `lib/orders/reference.ts`**

Use `node:crypto`'s `randomBytes`/`randomUUID` (available server-side) to build the two formats above. **Ruling (controller, during Task 2):** the plan originally called for an `import "server-only";` guard at the top of this file; `server-only` is not an installed dependency of this project (Next 16 does not ship it as an importable package, and the Global Constraints forbid adding a new npm dependency), so Vitest cannot resolve it. Do not add that import, here or in any other file this plan mentions it for (`lib/payments/simulate.ts`, `lib/admin/session.ts`). This module already only runs on the server by construction (`node:crypto` has no browser bundle), so the guard was belt-and-suspenders, not load-bearing; its absence is not a gap.

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run lib/orders/reference.test.ts`
Expected: PASS

- [ ] **Step 5: Write the failing tests for `lib/payments/simulate.ts`**

```ts
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { simulatePayment } from "./simulate";

describe("simulatePayment", () => {
  beforeEach(() => { delete process.env.DEMO_PAYMENT_FORCE_OUTCOME; });
  afterEach(() => { delete process.env.DEMO_PAYMENT_FORCE_OUTCOME; });

  it("honours the requested outcome by default", () => {
    expect(simulatePayment({ method: "paypal", requestedOutcome: "success" }).outcome).toBe("success");
    expect(simulatePayment({ method: "razorpay", requestedOutcome: "failure" }).outcome).toBe("failure");
  });

  it("an env override wins over the requested outcome", () => {
    process.env.DEMO_PAYMENT_FORCE_OUTCOME = "failure";
    expect(simulatePayment({ method: "paypal", requestedOutcome: "success" }).outcome).toBe("failure");
  });

  it("ignores an invalid env override value", () => {
    process.env.DEMO_PAYMENT_FORCE_OUTCOME = "banana";
    expect(simulatePayment({ method: "paypal", requestedOutcome: "success" }).outcome).toBe("success");
  });

  it("returns a transaction ref matching the method and an ISO processedAt", () => {
    const result = simulatePayment({ method: "razorpay", requestedOutcome: "success" });
    expect(result.transactionRef).toMatch(/^DEMO-RAZORPAY-/);
    expect(() => new Date(result.processedAt).toISOString()).not.toThrow();
  });
});
```

- [ ] **Step 6: Run to verify failure**

Run: `npx vitest run lib/payments/simulate.test.ts`
Expected: FAIL

- [ ] **Step 7: Implement `lib/payments/simulate.ts`**

```ts
import { generateTransactionRef } from "@/lib/orders/reference";
import type { PaymentMethod, PaymentOutcome } from "@/lib/orders/types";

export function simulatePayment(input: { method: PaymentMethod; requestedOutcome: PaymentOutcome }): {
  outcome: PaymentOutcome;
  transactionRef: string;
  processedAt: string;
} { /* body: an env override (DEMO_PAYMENT_FORCE_OUTCOME === "success" | "failure") wins; otherwise use input.requestedOutcome */ }
```

- [ ] **Step 8: Run to verify pass, typecheck, commit**

Run: `npx vitest run lib/payments/simulate.test.ts && npm run typecheck`

```bash
git add lib/orders/reference.ts lib/orders/reference.test.ts lib/payments/simulate.ts lib/payments/simulate.test.ts
git commit -m "feat(payments): add reference generators and the server-authoritative payment simulator"
```

---

### Task 3: Order store (file-backed, atomic, server-only)

**Files:**
- Create: `lib/orders/store.ts`
- Create: `lib/orders/store.test.ts`

**Interfaces:**
- Consumes: `Order`, `OrderItem`, `Customer`, `PaymentMethod`, `PaymentStatus`, `FulfillmentStatus`, `PaymentAttempt` (Task 1); `generateOrderReference` (Task 2).
- Produces: `createOrderStore(baseDir: string)` returning:
  - `createOrder(input: { customer: Customer; items: OrderItem[]; couponCode: string | null; subtotalCents: number; discountCents: number; taxCents: number; totalCents: number; paymentMethod: PaymentMethod }): Promise<Order>`
  - `getOrder(id: string): Promise<Order | null>`
  - `listOrders(filter?: { query?: string; paymentStatus?: PaymentStatus; dateFrom?: string; dateTo?: string }): Promise<Order[]>` (newest first)
  - `recordPaymentAttempt(id: string, attempt: PaymentAttempt, paymentStatus: PaymentStatus, fulfillmentStatus: FulfillmentStatus): Promise<Order | null>`
  - `updateFulfillmentStatus(id: string, status: FulfillmentStatus): Promise<Order | null>`
  - `getOrderStats(): Promise<{ totalOrders: number; totalCustomers: number; successfulTransactions: number; failedTransactions: number; pendingOrders: number; totalDemoSalesCents: number }>`
  - Also exports a default instance: `export const orderStore = createOrderStore(process.env.ORDERS_DATA_DIR?.trim() || path.join(process.cwd(), ".data"));` which Tasks 7, 8, 11 and 12 import. Tests import `createOrderStore` directly and point it at a fresh temp directory.

- [ ] **Step 1: Write the failing tests for `lib/orders/store.ts`**

```ts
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

  it("writes made from concurrent calls are not lost", async () => {
    await Promise.all(
      Array.from({ length: 10 }, () =>
        store.createOrder({ customer: CUSTOMER, items: ITEMS, couponCode: null, subtotalCents: 2000, discountCents: 0, taxCents: 160, totalCents: 2160, paymentMethod: "paypal" }),
      ),
    );
    expect((await store.listOrders()).length).toBe(10);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run lib/orders/store.test.ts`
Expected: FAIL (module not found)

- [ ] **Step 3: Implement `lib/orders/store.ts`**

Read the whole file into memory per call (`fs.readFile(path.join(baseDir, "orders.json"), "utf8")`, `[]` when `ENOENT`), mutate, write atomically (`writeFile` to `orders.json.tmp`, then `rename` over `orders.json`), creating `baseDir` with `fs.mkdir(baseDir, { recursive: true })` first. Guard every read-modify-write with a module-scoped-per-store async mutex (a `Promise` chain you `.then` onto, as `lib/storage.ts`'s comments describe the in-memory fallback pattern, but here serializing disk writes). `createOrder` builds the `Order` with `generateOrderReference()`, `paymentStatus: "pending"`, `fulfillmentStatus: "awaiting_payment"`, `paymentAttempts: []`, `confirmationPath: \`/order-confirmation/${id}\`` (use `crypto.randomUUID()` for `id`), and both timestamps set to `new Date().toISOString()`. `listOrders` filters case-insensitively over `orderReference`, `customer.name`, `customer.email` for `query`, and by inclusive ISO date-string comparison on `createdAt` for `dateFrom`/`dateTo`, sorted by `createdAt` descending. `getOrderStats` derives every field from one `listOrders()` call (distinct customers by email).

- [ ] **Step 4: Run to verify pass, typecheck, commit**

Run: `npx vitest run lib/orders/store.test.ts && npm run typecheck`

```bash
echo "/.data" >> .gitignore
git add lib/orders/store.ts lib/orders/store.test.ts .gitignore
git commit -m "feat(orders): add the file-backed, mutex-guarded order store"
```

---

### Task 4: Cart catalog provider and client cart store

**Files:**
- Create: `lib/cart/catalog.ts`
- Create: `components/layout/CartCatalogProvider.tsx`
- Create: `lib/cart/store.ts`
- Create: `lib/cart/store.test.ts`
- Create: `lib/cart/useCart.ts`
- Modify: `app/layout.tsx`

**Interfaces:**
- Consumes: `getProducts` (`lib/data`), `demoUnitPriceCents` (Task 1), `CartEntry` (Task 1), `computeOrderTotals` (Task 1).
- Produces: `getCartCatalog(): Promise<CartCatalog>` where `CartCatalog = { slug: string; name: string; brandColor: string; logo?: VendorLogo; unitPriceCents: number }[]` (`lib/cart/catalog.ts`); `CartCatalogProvider`, `useCartCatalog(): ReadonlyMap<string, CartCatalogEntry>` (mirrors `SearchIndexProvider`/`useProductLookup`).
- Produces (`lib/cart/store.ts`, client-only, mirrors `lib/storage.ts`): `CART_STORAGE_KEY`, `readCart(): CartEntry[]`, `addToCart(slug: string, quantity?: number): void` (merges quantity if already present, clamped to `MAX_ITEM_QUANTITY`), `setCartQuantity(slug: string, quantity: number): void` (removes the line when `quantity <= 0`), `removeFromCart(slug: string): void`, `clearCart(): void`, `useCartEntries(): readonly CartEntry[]` (a `useSyncExternalStore` hook, same shape as `useStoredList`).
- Produces (`lib/cart/useCart.ts`, `"use client"`): `useCart(): { lines: { slug: string; name: string; brandColor: string; logo?: VendorLogo; unitPriceCents: number; quantity: number; lineTotalCents: number }[]; itemCount: number; totals(couponCode: string | null): ReturnType<typeof computeOrderTotals>; add: (slug: string, quantity?: number) => void; setQuantity: (slug: string, quantity: number) => void; remove: (slug: string) => void; clear: () => void }`. Later tasks (5, 6, 7) use only `useCart()` — they never touch `lib/cart/store.ts` or the catalog directly.

- [ ] **Step 1: Implement `lib/cart/catalog.ts`**

```ts
import { getProducts } from "@/lib/data";
import { demoUnitPriceCents } from "@/lib/orders/pricing";
import type { VendorLogo } from "@/lib/data";

export interface CartCatalogEntry {
  slug: string;
  name: string;
  brandColor: string;
  logo?: VendorLogo;
  unitPriceCents: number;
}
export type CartCatalog = CartCatalogEntry[];

let cached: Promise<CartCatalog> | null = null;
export function getCartCatalog(): Promise<CartCatalog> {
  cached ??= getProducts().then((products) =>
    products.map((p) => ({ slug: p.slug, name: p.name, brandColor: p.brandColor, logo: p.logo, unitPriceCents: demoUnitPriceCents(p) })),
  );
  return cached;
}
```

- [ ] **Step 2: Implement `components/layout/CartCatalogProvider.tsx`**

Same shape as `components/layout/SearchIndexProvider.tsx`: a `"use client"` context carrying a `CartCatalog`, with `CartCatalogProvider({ catalog, children })` and `useCartCatalog(): ReadonlyMap<string, CartCatalogEntry>` built via `useMemo(() => new Map(catalog.map((c) => [c.slug, c])), [catalog])`.

- [ ] **Step 3: Wire it into `app/layout.tsx`**

Fetch `await getCartCatalog()` alongside `getSearchIndex()` and wrap `<Header />{children}<Footer /><CompareTray />` in `<CartCatalogProvider catalog={cartCatalog}>` (nested inside or beside the existing `SearchIndexProvider`, either order is fine since they are independent contexts).

- [ ] **Step 4: Write the failing tests for `lib/cart/store.ts`**

```ts
// jsdom-free: lib/storage.ts's own tests show localStorage can be stubbed; reuse that style.
import { describe, expect, it, beforeEach } from "vitest";
import { addToCart, clearCart, readCart, removeFromCart, setCartQuantity } from "./store";

beforeEach(() => { clearCart(); });

describe("cart store", () => {
  it("adds a new line at quantity 1 by default", () => {
    addToCart("hubspot-crm");
    expect(readCart()).toEqual([{ slug: "hubspot-crm", quantity: 1 }]);
  });
  it("merges quantity when adding an existing slug again", () => {
    addToCart("hubspot-crm", 2);
    addToCart("hubspot-crm", 3);
    expect(readCart()).toEqual([{ slug: "hubspot-crm", quantity: 5 }]);
  });
  it("clamps quantity to MAX_ITEM_QUANTITY", () => {
    addToCart("hubspot-crm", 100);
    expect(readCart()[0].quantity).toBeLessThanOrEqual(20);
  });
  it("setCartQuantity replaces the quantity, removing the line at zero", () => {
    addToCart("hubspot-crm", 1);
    setCartQuantity("hubspot-crm", 4);
    expect(readCart()).toEqual([{ slug: "hubspot-crm", quantity: 4 }]);
    setCartQuantity("hubspot-crm", 0);
    expect(readCart()).toEqual([]);
  });
  it("removeFromCart drops the line", () => {
    addToCart("hubspot-crm");
    addToCart("asana");
    removeFromCart("hubspot-crm");
    expect(readCart()).toEqual([{ slug: "asana", quantity: 1 }]);
  });
  it("clearCart empties the list", () => {
    addToCart("hubspot-crm");
    clearCart();
    expect(readCart()).toEqual([]);
  });
});
```

(Vitest's `environment: "node"` per `vitest.config.mts` has no `localStorage`; `lib/storage.ts`'s `getStorage()` already treats that as "missing" and falls back to its in-memory map, so these tests exercise that fallback — no jsdom needed.)

- [ ] **Step 5: Run to verify failure**

Run: `npx vitest run lib/cart/store.test.ts`
Expected: FAIL

- [ ] **Step 6: Implement `lib/cart/store.ts`**

Build it directly on `lib/storage.ts`'s exported `readJson`/`writeJson` (not `readList`/`writeList`, since entries are objects, not strings) plus the same `listeners`/`notify`/`subscribeList`-shaped machinery duplicated for `CartEntry[]` (or, if `lib/storage.ts` is easy to generalize without breaking its existing exports/tests, add a small `readTypedList<T>`/`writeTypedList<T>` pair there instead of duplicating — implementer's choice, but do not change any existing exported behavior of `lib/storage.ts`). `useCartEntries` is a `useSyncExternalStore` hook over the same subscription key as `CART_STORAGE_KEY`.

- [ ] **Step 7: Run to verify pass**

Run: `npx vitest run lib/cart/store.test.ts`
Expected: PASS

- [ ] **Step 8: Implement `lib/cart/useCart.ts`**

`"use client"`. Combine `useCartEntries()` with `useCartCatalog()`: for each entry, look up the catalog row (skip/drop silently if a slug no longer exists in the catalogue — e.g. demo content changed), compute `lineTotalCents = unitPriceCents * quantity`. `totals(couponCode)` calls `computeOrderTotals(lines.map(l => ({ unitPriceCents: l.unitPriceCents, quantity: l.quantity })), couponCode)`. `add`/`setQuantity`/`remove`/`clear` forward to the Task 4 store functions.

- [ ] **Step 9: Typecheck, lint, commit**

Run: `npm run typecheck && npm run lint`

```bash
git add lib/cart/ components/layout/CartCatalogProvider.tsx app/layout.tsx
git commit -m "feat(cart): add the cart catalog provider and client cart store"
```

---

### Task 5: Add-to-cart UI and the header cart link; demote the external redirect CTAs

**Files:**
- Create: `components/cart/AddToCartButton.tsx`
- Create: `components/cart/CartLink.tsx`
- Modify: `components/layout/Header.tsx`
- Modify: `components/product/ProductHeader.tsx`
- Modify: `components/product/PriceGlance.tsx`

**Interfaces:**
- Consumes: `useCart()` (Task 4); `Button`/`buttonClasses` (`components/ui/Button.tsx`); `isWebUrl` (`lib/utils.ts`).
- Produces: `AddToCartButton({ slug, name, className }: { slug: string; name: string; className?: string })` — a quantity stepper (default 1) plus an "Add to cart" button that calls `useCart().add(slug, quantity)` and shows an inline "Added" confirmation (e.g. via `sonner`'s `toast`, already a dependency) without navigating away. `CartLink({ className }: { className?: string })` — a header icon link to `/cart` with a small count badge from `useCart().itemCount`, styled like the existing "Saved items" bookmark link in `Header.tsx`.

- [ ] **Step 1: Implement `components/cart/AddToCartButton.tsx`**

`"use client"`. A small quantity `<input type="number" min={1} max={20}>` (or `-`/`+` buttons) next to a `Button` whose `onClick` calls `add(slug, quantity)` then `toast.success(\`Added ${name} to your cart\`)` (import `toast` from `"sonner"`, consistent with any existing `sonner` usage — check for one with `grep -rn "from \"sonner\"" components app` and follow its call shape).

- [ ] **Step 2: Implement `components/cart/CartLink.tsx`**

`"use client"`. Same icon-link shape as the `Bookmark`/`/saved` link in `Header.tsx`, using a `ShoppingCart` icon from `lucide-react`, with a badge (`<span>` absolutely positioned) showing `itemCount` when `> 0` (cap the displayed text at "9+").

- [ ] **Step 3: Wire `CartLink` into `components/layout/Header.tsx`**

Add `<CartLink />` next to the existing `/saved` link.

- [ ] **Step 4: Replace the primary "Visit website" CTA in `components/product/ProductHeader.tsx`**

Render `<AddToCartButton slug={product.slug} name={product.name} />` as the primary action (`buttonClasses({ variant: "primary" })` territory). Keep the vendor `website` link, but demote it to a smaller, secondary/tertiary styled link (e.g. `variant: "ghost"` or a plain text link with the external-link icon), so visiting the vendor's own site is still possible but is no longer the purchase action.

- [ ] **Step 5: Replace the primary "Visit website" CTA in `components/product/PriceGlance.tsx`**

Same change: `<AddToCartButton>` becomes the primary button in the `mt-5 grid gap-2` block; "Visit website" moves to secondary (`variant: "secondary"` or below "See all plans"), still present and still opening the real vendor site in a new tab.

- [ ] **Step 6: Typecheck, lint, manual check, commit**

Run: `npm run typecheck && npm run lint`

Manual check: `npm run dev`, open a product page, confirm the primary button is "Add to cart" (not an outbound link), confirm the header cart icon's badge increments, confirm "Visit website" is still present and still opens the real vendor site.

```bash
git add components/cart/AddToCartButton.tsx components/cart/CartLink.tsx components/layout/Header.tsx components/product/ProductHeader.tsx components/product/PriceGlance.tsx
git commit -m "feat(cart): add Add to Cart UI and demote external purchase redirects"
```

---

### Task 6: Cart page

**Files:**
- Create: `components/cart/CartItemRow.tsx`
- Create: `components/cart/CartSummary.tsx`
- Create: `app/cart/page.tsx`

**Interfaces:**
- Consumes: `useCart()` (Task 4); `EmptyState` (`components/ui/EmptyState.tsx`); `Button` (`components/ui/Button.tsx`); `Container` (`components/ui/Container.tsx`).
- Produces: `CartItemRow({ line, onQuantityChange, onRemove }: { line: ReturnType<typeof useCart>["lines"][number]; onQuantityChange: (slug: string, quantity: number) => void; onRemove: (slug: string) => void })`. `CartSummary({ totals, couponCode, onCouponCodeChange, onApplyCoupon, couponError }: { totals: ReturnType<typeof computeOrderTotals>; couponCode: string; onCouponCodeChange: (value: string) => void; onApplyCoupon: () => void; couponError: string | null })` (also reused by Task 7's checkout page).

- [ ] **Step 1: Implement `components/cart/CartItemRow.tsx`**

One row: logo/monogram + name, a quantity stepper (reuse the same control shape as `AddToCartButton`'s stepper, or extract a shared `QuantityStepper` if that's cleaner — implementer's call), the line total formatted as currency, and a remove button.

- [ ] **Step 2: Implement `components/cart/CartSummary.tsx`**

Subtotal / "Demo discount (DEMO10)" (only shown when `totals.couponApplied`) / "Demo tax (8%)" / Total, each as a labelled row with the amount right-aligned, plus a coupon-code text input + "Apply" button and an inline error when `couponError` is set (e.g. "That code isn't valid."). Include a one-line note that pricing is simulated for this demo build (consistent with `DemoDataNotice`'s tone; it does not need to be the full `DemoDataNotice` component, a short `<p>` is enough here since the big notice lives on the cart page itself per Step 3).

- [ ] **Step 3: Implement `app/cart/page.tsx`**

`"use client"` page (cart is entirely client-state). Renders `DemoDataNotice`-style banner adapted to say pricing/checkout is a demo simulation, the list of `CartItemRow`s (or `EmptyState` when `lines.length === 0`, with a link to `/software`), `CartSummary`, and a "Proceed to checkout" `Button` (disabled when the cart is empty) linking to `/checkout`. Coupon code state (`useState`) is lifted here and validated against `DEMO_COUPON_CODE` (Task 1) before being accepted, purely for the live-preview total shown on this page — Task 7's Server Action re-validates it server-side regardless.

- [ ] **Step 4: Typecheck, lint, manual check, commit**

Run: `npm run typecheck && npm run lint`

Manual check: add two different products to the cart from their product pages, open `/cart`, change a quantity, remove a line, apply `DEMO10`, confirm totals update and the empty state appears after removing everything.

```bash
git add components/cart/CartItemRow.tsx components/cart/CartSummary.tsx app/cart/page.tsx
git commit -m "feat(cart): add the cart page"
```

---

### Task 7: Checkout form and the order-creation Server Action

**Files:**
- Modify: `lib/validation.ts` (add `addressSchema`, `checkoutSchema`)
- Create: `lib/validation.test.ts` additions — actually create only if the file doesn't already have one; check first. If `lib/validation.ts` has no existing test file, create `lib/validation.test.ts` with only the new schema's cases (do not retroactively test the pre-existing schemas).
- Create: `lib/orders/actions.ts` (this task adds only `createOrderAction`; Task 8 adds `payOrderAction` to the same file)
- Create: `components/checkout/CheckoutForm.tsx`
- Create: `app/checkout/page.tsx`

**Interfaces:**
- Consumes: `useCart()` (Task 4); `CartSummary` (Task 6); `Field`/`FormAlert`/`describedBy`/`inputClass`/`HoneypotInput` (`components/forms/fields.tsx`); `HONEYPOT_FIELD`/`honeypotField`-equivalent pattern from `lib/validation.ts`; `getProduct` (`lib/data`); `computeOrderTotals`, `MAX_ITEM_QUANTITY`, `DEMO_COUPON_CODE` (Task 1); `orderStore` (Task 3).
- Produces: `checkoutSchema` (customer name/email/phone + billing address fields) in `lib/validation.ts`. `createOrderAction(input: { items: { slug: string; quantity: number }[]; couponCode: string | null; customer: CheckoutValues; paymentMethod: PaymentMethod }): Promise<{ ok: true; orderId: string } | { ok: false; error: string }>` (`'use server'`, in `lib/orders/actions.ts`) — Task 8 imports nothing from this task's half of the file, but appends to it. `CheckoutForm({ onSubmit, pending }: { onSubmit: (values: CheckoutValues, paymentMethod: PaymentMethod) => void; pending: boolean })`.

- [ ] **Step 1: Add `addressSchema` and `checkoutSchema` to `lib/validation.ts`**

Follow the file's existing `textField`/`emailField` helpers. `addressSchema`: `line1` (textField, 3–120), `line2` optional (max 120), `city`/`state` (textField, 2–80), `postalCode` (textField, 2–20), `country` (textField, 2–60). `checkoutSchema`: `name` (textField, 2–100), `email` (`emailField`), `phone` (textField, 7–30), `billingAddress: addressSchema`, `[HONEYPOT_FIELD]: honeypotField`-equivalent (reuse the existing exported `HONEYPOT_FIELD` constant and the private `honeypotField` builder — export it if it is not already, since this is the first time a *second* file needs it; check whether `honeypotField` is currently exported before deciding whether to add an export). Export `CheckoutInput`/`CheckoutValues` the same way the file's other schemas do.

- [ ] **Step 2: Write the failing tests for the new schema**

```ts
import { describe, expect, it } from "vitest";
import { checkoutSchema } from "./validation";

const VALID = {
  name: "Jamie Lee", email: "jamie@example.com", phone: "+1 555 0100 0100",
  billingAddress: { line1: "1 Main St", city: "Springfield", state: "IL", postalCode: "62701", country: "US" },
};

describe("checkoutSchema", () => {
  it("accepts a complete, valid submission", () => {
    expect(checkoutSchema.safeParse(VALID).success).toBe(true);
  });
  it("rejects a missing billing address field", () => {
    const { billingAddress, ...rest } = VALID;
    const result = checkoutSchema.safeParse({ ...rest, billingAddress: { ...billingAddress, city: "" } });
    expect(result.success).toBe(false);
  });
  it("rejects an invalid email", () => {
    expect(checkoutSchema.safeParse({ ...VALID, email: "not-an-email" }).success).toBe(false);
  });
});
```

- [ ] **Step 3: Run to verify failure, then implement, then verify pass**

Run: `npx vitest run lib/validation.test.ts` (FAIL, then PASS after Step 1's implementation)

- [ ] **Step 4: Write the failing tests for `createOrderAction`**

```ts
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
```

Note on test isolation: this is the first test file to exercise the `orderStore` *singleton* (via `createOrderAction`) rather than `createOrderStore` directly; `vi.resetModules()` + setting `ORDERS_DATA_DIR` before each dynamic `import("./actions")` is required so each test gets an isolated store. If this proves flaky, change `lib/orders/actions.ts` to accept an injected store (defaulting to the singleton) instead, and have the test import `createOrderStore` directly — prefer whichever keeps the test deterministic.

- [ ] **Step 5: Run to verify failure**

Run: `npx vitest run lib/orders/actions.test.ts`
Expected: FAIL

- [ ] **Step 6: Implement `createOrderAction` in `lib/orders/actions.ts`**

```ts
"use server";
```

Validate `customer` with `checkoutSchema.safeParse`; validate `items`: non-empty, no duplicate slugs, each `quantity` an integer in `[1, MAX_ITEM_QUANTITY]`, each `slug` resolves via `getProduct(slug)` (drop/reject on any miss — reject the whole order rather than silently skipping, so the customer isn't charged for less than they saw). Build `OrderItem[]` from the *resolved* products (`product.name`, `demoUnitPriceCents(product)`), compute totals via `computeOrderTotals`, call `orderStore.createOrder(...)`, return `{ ok: true, orderId: order.id }`. Return `{ ok: false, error: "..." }` (a short, user-facing message) for every validation failure instead of throwing, so the client can show it inline.

- [ ] **Step 7: Run to verify pass, typecheck**

Run: `npx vitest run lib/orders/actions.test.ts && npm run typecheck`

- [ ] **Step 8: Implement `components/checkout/CheckoutForm.tsx`**

`"use client"`. Same shape as `ContactForm.tsx`: `useForm` + `zodResolver(checkoutSchema)`, `Field` for each input (name, email, phone, and the five address fields), a payment-method chooser (two large selectable cards or radio buttons: "PayPal" and "Razorpay", each showing the real `/public/logos/paypal.svg` for PayPal and a plain text "Razorpay" wordmark badge for Razorpay — no fabricated logo asset), `HoneypotInput`, and a submit button. On valid submit, calls the `onSubmit(values, paymentMethod)` prop (the page component owns calling the Server Action, so this component stays a dumb form — easier to keep `pending` state in one place).

- [ ] **Step 9: Implement `app/checkout/page.tsx`**

`"use client"`. Reads `useCart()`; if `lines.length === 0`, render a short message with a link back to `/cart` (do not silently redirect — a `useEffect` redirect is fine too, implementer's choice, but the empty state must be reachable/testable by a human, not a flash of blank page). Otherwise renders `CheckoutForm` beside a read-only `CartSummary` (Task 6) of the current cart. On submit, calls `createOrderAction({ items: lines.map(l => ({ slug: l.slug, quantity: l.quantity })), couponCode, customer: values, paymentMethod })` inside a `useTransition`-wrapped handler; on `{ ok: true }`, calls `clear()` from `useCart()` and `router.push(\`/checkout/pay/${orderId}\`)`; on `{ ok: false }`, surfaces `error` via the same `FormAlert`-style banner `ContactForm.tsx` uses for its honeypot-retry message.

- [ ] **Step 10: Typecheck, lint, manual check, commit**

Run: `npm run typecheck && npm run lint`

Manual check: add an item to the cart, go to `/checkout`, submit invalid data (see inline errors), submit valid data, confirm the cart empties and the browser lands on `/checkout/pay/<id>` (a 404 is expected at this point — Task 8 adds that page).

```bash
git add lib/validation.ts lib/validation.test.ts lib/orders/actions.ts lib/orders/actions.test.ts components/checkout/CheckoutForm.tsx app/checkout/page.tsx
git commit -m "feat(checkout): add the checkout form and order-creation Server Action"
```

---

### Task 8: Payment simulation page and the pay Server Action

**Files:**
- Create: `components/checkout/PaymentPanel.tsx`
- Create: `app/checkout/pay/[orderId]/page.tsx`
- Modify: `lib/orders/actions.ts` (append `payOrderAction`)
- Modify: `lib/orders/actions.test.ts` (append `payOrderAction` cases)

**Interfaces:**
- Consumes: `orderStore` (Task 3), `simulatePayment` (Task 2), `PaymentAttempt`/`PaymentOutcome`/`Order` (Task 1).
- Produces: `payOrderAction(input: { orderId: string; requestedOutcome: PaymentOutcome }): Promise<{ ok: true; order: Order } | { ok: false; error: string }>` (appended to `lib/orders/actions.ts`, `'use server'` already in scope for the file). `PaymentPanel({ order, onSimulate, pending }: { order: Order; onSimulate: (outcome: PaymentOutcome) => void; pending: boolean })`.

- [ ] **Step 1: Write the failing tests for `payOrderAction` (append to `lib/orders/actions.test.ts`)**

```ts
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
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run lib/orders/actions.test.ts`
Expected: FAIL on the new `describe` block

- [ ] **Step 3: Implement `payOrderAction`**

Load the order via `orderStore.getOrder(orderId)`; return `{ ok: false, error: "Order not found." }` if missing. If `order.paymentStatus === "demo_success"`, return `{ ok: true, order }` unchanged (idempotent — do not call the simulator again). Otherwise call `simulatePayment({ method: order.paymentMethod, requestedOutcome })`, build a `PaymentAttempt`, map `outcome` to `PaymentStatus` (`"success" -> "demo_success"`, `"failure" -> "demo_failed"`) and `FulfillmentStatus` (`"demo_success" -> "processing"`, otherwise keep `"awaiting_payment"`), and call `orderStore.recordPaymentAttempt(...)`.

- [ ] **Step 4: Run to verify pass, typecheck**

Run: `npx vitest run lib/orders/actions.test.ts && npm run typecheck`

- [ ] **Step 5: Implement `components/checkout/PaymentPanel.tsx`**

`"use client"`. Branches on `order.paymentMethod` for styling only (PayPal: `/public/logos/paypal.svg` + PayPal blue; Razorpay: text wordmark + its blue, e.g. `#3395FF`), shows the order's `totalCents` as the amount due, a prominent "This is a DEMO payment screen. No real payment is processed and no card or bank details are collected." notice, and two controls: a primary "Simulate successful payment" button and a visually distinct secondary "Simulate failed payment" button (e.g. under a small "Developer testing controls" label), each disabled while `pending` and calling `onSimulate("success" | "failure")`.

- [ ] **Step 6: Implement `app/checkout/pay/[orderId]/page.tsx`**

Server component loads `await orderStore.getOrder(orderId)`; `notFound()` if missing. If `order.paymentStatus === "demo_success"`, `redirect(order.confirmationPath)` (nothing left to do here). Otherwise render a client wrapper that holds `PaymentPanel`, wires its `onSimulate` to `payOrderAction({ orderId, requestedOutcome: outcome })` inside a `useTransition`, and on `{ ok: true, order }`: if `order.paymentStatus === "demo_success"`, `router.push(order.confirmationPath)`; if `"demo_failed"`, show an inline "Payment failed (demo)" message with the panel still available to retry.

- [ ] **Step 7: Typecheck, lint, manual check, commit**

Run: `npm run typecheck && npm run lint`

Manual check: from `/checkout`, submit a valid order, land on the pay page, click "Simulate failed payment" (see the failure message, panel still usable), click "Simulate successful payment" (land on `/order-confirmation/<id>` — expect a 404 there until Task 9).

```bash
git add components/checkout/PaymentPanel.tsx app/checkout/pay/ lib/orders/actions.ts lib/orders/actions.test.ts
git commit -m "feat(checkout): add the demo payment simulation page and action"
```

---

### Task 9: Order confirmation page

**Files:**
- Create: `components/orders/ConfirmationDocument.tsx`
- Create: `app/order-confirmation/[orderId]/page.tsx`

**Interfaces:**
- Consumes: `orderStore` (Task 3), `Order` (Task 1).
- Produces: `ConfirmationDocument({ order, variant }: { order: Order; variant: "customer" | "admin" })` — the shared printable receipt body; Task 12's admin order detail page reuses it with `variant="admin"` (same content; `variant` only toggles whether a "print" control is shown, since the admin page already has its own chrome).

- [ ] **Step 1: Implement `components/orders/ConfirmationDocument.tsx`**

A prominent top banner, in both normal and `@media print` styles, reading something like "TEST TRANSACTION — DEMO PAYMENT, NOT A REAL CHARGE" (exact wording is free, but it must be impossible to miss and must not be removable by print preview — put it in the normal document flow, not an overlay that `print` CSS could hide). Below it: order reference, demo transaction reference (from the latest `paymentAttempts` entry), status line ("Demo payment successful" / "Demo payment failed"), customer name/email, billing address, an items table (name, quantity, unit price, line total), the subtotal/discount/tax/total breakdown, payment method, and — only when `paymentStatus === "demo_success"` — a note that the (demo) software will be "delivered" within 24 hours, plus a second explicit line that this is a demonstration environment and no software is actually sent automatically. A `"use client"` "Print" button (`window.print()`) is only rendered when `variant === "customer"`.

- [ ] **Step 2: Implement `app/order-confirmation/[orderId]/page.tsx`**

Server component. `notFound()` if `orderStore.getOrder(orderId)` is `null`. `redirect(\`/checkout/pay/${orderId}\`)` if `paymentStatus === "pending"` (nothing to confirm yet — Review Focus item). Otherwise render `<ConfirmationDocument order={order} variant="customer" />` inside the page's normal layout chrome.

- [ ] **Step 3: Typecheck, lint, manual check, commit**

Run: `npm run typecheck && npm run lint`

Manual check: complete a demo purchase end to end (cart → checkout → simulate success), confirm the confirmation page shows the TEST TRANSACTION banner, correct totals, and the 24-hour note; use the browser's print preview and confirm the banner is still visible there too. Separately, visit `/order-confirmation/<a still-pending order's id>` directly and confirm it redirects to the pay page instead of showing a blank/success page.

```bash
git add components/orders/ConfirmationDocument.tsx app/order-confirmation/
git commit -m "feat(checkout): add the printable, watermarked demo order confirmation page"
```

---

### Task 10: Admin authentication

**Files:**
- Create: `lib/admin/session.ts`
- Create: `lib/admin/session.test.ts`
- Create: `lib/admin/actions.ts`
- Create: `components/admin/AdminLoginForm.tsx`
- Create: `app/admin/login/page.tsx`
- Create: `app/admin/(protected)/layout.tsx`
- Modify: `lib/validation.ts` (add `adminLoginSchema`)

**Interfaces:**
- Produces (`lib/admin/session.ts` — server-only by construction, since it imports `next/headers` and `node:crypto`; do not add `import "server-only"`, see Task 2's ruling): `ADMIN_SESSION_COOKIE = "fr_admin_session"`, `signSession(expiresAtMs: number): string`, `verifySessionValue(value: string | undefined): boolean` (pure, used by the test and by the cookie-reading functions below), `createAdminSession(): Promise<void>` (sets the cookie via `cookies()`), `isAdminAuthenticated(): Promise<boolean>` (reads the cookie via `cookies()` and calls `verifySessionValue`), `destroyAdminSession(): Promise<void>`.
- Produces (`lib/admin/actions.ts`, `'use server'`): `adminLoginAction(prevState: { error?: string } | undefined, formData: FormData): Promise<{ error?: string }>` (validates with `adminLoginSchema`, compares against `process.env.ADMIN_USERNAME`/`ADMIN_PASSWORD` with `node:crypto`'s `timingSafeEqual` guarded by a length check, calls `createAdminSession()` and `redirect("/admin")` on success), `adminLogoutAction(): Promise<never>` (calls `destroyAdminSession()` then `redirect("/admin/login")`).
- Produces: Tasks 11 and 12's protected layout/pages all gate on `isAdminAuthenticated()`.

- [ ] **Step 1: Add `adminLoginSchema` to `lib/validation.ts`**

```ts
export const adminLoginSchema = z.object({
  username: textField("the admin username", 1, 100),
  password: z.string({ error: "Enter the admin password." }).min(1, { error: "Enter the admin password." }),
});
export type AdminLoginInput = z.input<typeof adminLoginSchema>;
```

- [ ] **Step 2: Write the failing tests for `lib/admin/session.ts`**

```ts
import { beforeEach, describe, expect, it } from "vitest";
import { signSession, verifySessionValue } from "./session";

beforeEach(() => { process.env.ADMIN_SESSION_SECRET = "test-secret-at-least-32-bytes-long"; });

describe("admin session signing", () => {
  it("a freshly signed, unexpired value verifies", () => {
    expect(verifySessionValue(signSession(Date.now() + 60_000))).toBe(true);
  });
  it("an expired value does not verify", () => {
    expect(verifySessionValue(signSession(Date.now() - 1))).toBe(false);
  });
  it("a tampered value does not verify", () => {
    const value = signSession(Date.now() + 60_000);
    expect(verifySessionValue(value.slice(0, -1) + (value.endsWith("a") ? "b" : "a"))).toBe(false);
  });
  it("undefined/garbage input does not verify", () => {
    expect(verifySessionValue(undefined)).toBe(false);
    expect(verifySessionValue("not-a-valid-session-value")).toBe(false);
  });
});
```

- [ ] **Step 3: Run to verify failure**

Run: `npx vitest run lib/admin/session.test.ts`
Expected: FAIL

- [ ] **Step 4: Implement `lib/admin/session.ts`**

`signSession(expiresAtMs)` returns `${expiresAtMs}.${hmacHex}` where `hmacHex = createHmac("sha256", process.env.ADMIN_SESSION_SECRET ?? "").update(String(expiresAtMs)).digest("hex")`. `verifySessionValue` splits on the last `.`, re-derives the HMAC for the parsed `expiresAtMs`, compares with `timingSafeEqual` on equal-length `Buffer`s (return `false` immediately on any parse error or length mismatch, never throw), and checks `Date.now() < expiresAtMs`. `createAdminSession()`/`isAdminAuthenticated()`/`destroyAdminSession()` wrap `cookies()` from `next/headers` (all `async`, per this project's Next.js docs — `await cookies()`), using an 8-hour expiry, `httpOnly: true`, `sameSite: "lax"`, `secure: process.env.NODE_ENV === "production"`, `path: "/admin"`.

- [ ] **Step 5: Run to verify pass, typecheck**

Run: `npx vitest run lib/admin/session.test.ts && npm run typecheck`

- [ ] **Step 6: Implement `lib/admin/actions.ts`**

```ts
"use server";
```

`adminLoginAction`: parse `formData` with `adminLoginSchema` (via `Object.fromEntries(formData)`); on failure return `{ error: "Enter a username and password." }`. Compare `username`/`password` against `process.env.ADMIN_USERNAME`/`ADMIN_PASSWORD`: if either env var is unset, return `{ error: "Admin login is not configured." }` (fail closed, never fall back to a default credential); otherwise use `timingSafeEqual` on equal-length buffers for both fields (pad the shorter side before comparing lengths to avoid a timing leak from length alone — or simpler and acceptable here: compare HMACs of both strings with the same session secret, which are fixed-length, then compare those with `timingSafeEqual`). On match, `await createAdminSession()` then `redirect("/admin")`; otherwise return `{ error: "Invalid username or password." }`.

- [ ] **Step 7: Implement `components/admin/AdminLoginForm.tsx`**

`"use client"`. `useActionState(adminLoginAction, undefined)` per the Next.js auth guide's pattern (`app/actions/auth.ts` example), with `Field` for username/password and the returned `state?.error` shown via the existing `FormAlert`-style banner.

- [ ] **Step 8: Implement `app/admin/login/page.tsx`**

Simple page rendering `AdminLoginForm` inside the site's normal layout chrome, with a short note that this is a demo admin account, not a real customer account system.

- [ ] **Step 9: Implement `app/admin/(protected)/layout.tsx`**

Server component: `if (!(await isAdminAuthenticated())) redirect("/admin/login");` then render `children` (optionally wrapped in a shared `AdminShell` — Task 11 creates `AdminShell`, so this task may render `children` bare and Task 11 adds the shell, or this task may add a minimal inline header with a logout button bound to `adminLogoutAction`; pick whichever keeps this task's diff focused on auth, and let Task 11 extract/polish the shell if needed).

- [ ] **Step 10: Typecheck, lint, manual check, commit**

Run: `npm run typecheck && npm run lint`

Manual check: set `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET` in `.env.local` (document these three in Task 13's README/`.env.example` update — for now just set them locally to test), visit `/admin` while logged out (redirected to `/admin/login`), log in with the wrong password (error shown, still on login), log in with the right credentials (redirected to `/admin`, which 404s until Task 11 — that's expected here), confirm the session survives a reload and expires after tampering with the cookie value in dev tools.

```bash
git add lib/admin/ lib/validation.ts components/admin/AdminLoginForm.tsx app/admin/login/ "app/admin/(protected)/layout.tsx"
git commit -m "feat(admin): add cookie-session admin authentication"
```

---

### Task 11: Admin dashboard overview

**Files:**
- Create: `components/admin/AdminShell.tsx`
- Create: `components/admin/StatTile.tsx`
- Create: `app/admin/(protected)/page.tsx`
- Modify: `app/admin/(protected)/layout.tsx` (use `AdminShell` if Task 10 left it inline)

**Interfaces:**
- Consumes: `orderStore.getOrderStats()` (Task 3); `isAdminAuthenticated`/`adminLogoutAction` (Task 10).
- Produces: `AdminShell({ children }: { children: ReactNode })` — nav (Dashboard / Orders) + a logout button (`<form action={adminLogoutAction}>`), used by this task's and Task 12's protected pages. `StatTile({ label, value, tone }: { label: string; value: string; tone?: "default" | "success" | "warning" | "danger" })`.

- [ ] **Step 1: Implement `components/admin/StatTile.tsx`**

A small card (reuse `Badge`'s tone palette or a simple `cn`-based variant map) showing `label` as a `type-label` and `value` as a large number/currency string.

- [ ] **Step 2: Implement `components/admin/AdminShell.tsx`**

Top bar with "Faresolution Admin (Demo)" branding, links to `/admin` and `/admin/orders`, and a logout `<form action={adminLogoutAction}><button type="submit">Log out</button></form>`.

- [ ] **Step 3: Implement `app/admin/(protected)/page.tsx`**

`const stats = await orderStore.getOrderStats();` then six `StatTile`s: Total orders, Total customers, Successful demo transactions, Failed transactions, Pending orders, Total demo sales value (format `totalDemoSalesCents` as currency — reuse/extend a small formatter; `lib/utils.ts` may already have one, check before writing a new one).

- [ ] **Step 4: If Task 10 left the protected layout without a shell, wrap `children` in `AdminShell` now**

- [ ] **Step 5: Typecheck, lint, manual check, commit**

Run: `npm run typecheck && npm run lint`

Manual check: with a couple of demo orders created from Tasks 7–9, open `/admin`, confirm the six numbers match what was actually created (one pending, one succeeded, one failed, etc. — create enough variety by hand to check each tile).

```bash
git add components/admin/StatTile.tsx components/admin/AdminShell.tsx "app/admin/(protected)/page.tsx" "app/admin/(protected)/layout.tsx"
git commit -m "feat(admin): add the dashboard overview with order stats"
```

---

### Task 12: Admin order management (list, detail, fulfillment)

**Files:**
- Create: `components/admin/OrdersTable.tsx`
- Create: `components/admin/FulfillmentControl.tsx`
- Create: `app/admin/(protected)/orders/page.tsx`
- Create: `app/admin/(protected)/orders/[orderId]/page.tsx`
- Modify: `lib/orders/actions.ts` (append `updateFulfillmentStatusAction`)
- Modify: `lib/orders/actions.test.ts` (append its tests)

**Interfaces:**
- Consumes: `orderStore` (Task 3); `isAdminAuthenticated` (Task 10); `ConfirmationDocument` (Task 9); `AdminShell` (Task 11); `@tanstack/react-table`.
- Produces: `updateFulfillmentStatusAction(input: { orderId: string; status: FulfillmentStatus }): Promise<{ ok: true } | { ok: false; error: string }>` (`'use server'`, re-checks `isAdminAuthenticated()` itself — Review Focus item: never rely on the layout alone). `OrdersTable({ orders }: { orders: Order[] })` (client component using `@tanstack/react-table`'s `useReactTable`/`getCoreRowModel`, columns: Order reference, Customer (name + email), Date, Method, Payment status (coloured `Badge`), Total, Fulfillment status, a "View" link to `/admin/orders/[id]`). `FulfillmentControl({ orderId, current, paymentStatus }: { orderId: string; current: FulfillmentStatus; paymentStatus: PaymentStatus })` — a client `<select>` + "Save" (disabled until `paymentStatus === "demo_success"`) and a one-click "Mark delivered" button, both calling `updateFulfillmentStatusAction`.

- [ ] **Step 1: Write the failing tests for `updateFulfillmentStatusAction` (append to `lib/orders/actions.test.ts`)**

`updateFulfillmentStatusAction` calls `isAdminAuthenticated()` (Task 10), which calls `cookies()` from `next/headers` — unavailable outside a real request, so it throws (or is meaningless) in a plain Vitest module test. Mock the session module at the top of the file so the "happy path" tests can simulate "logged in" and one test can simulate "logged out":

```ts
// Top of the file, alongside the other imports (vi.mock calls are hoisted by Vitest,
// so position in the file doesn't matter, but keep it near the other imports for clarity).
vi.mock("@/lib/admin/session", () => ({ isAdminAuthenticated: vi.fn().mockResolvedValue(true) }));
```

```ts
describe("updateFulfillmentStatusAction", () => {
  it("updates the fulfillment status of an existing order when the caller is authenticated", async () => {
    const { createOrderAction, updateFulfillmentStatusAction } = await import("./actions");
    const created = await createOrderAction({ items: [{ slug: "hubspot-crm", quantity: 1 }], couponCode: null, customer: CUSTOMER, paymentMethod: "paypal" });
    if (!created.ok) throw new Error("setup failed");
    const result = await updateFulfillmentStatusAction({ orderId: created.orderId, status: "delivered" });
    expect(result.ok).toBe(true);
  });

  it("returns ok: false for an unknown order id", async () => {
    const { updateFulfillmentStatusAction } = await import("./actions");
    const result = await updateFulfillmentStatusAction({ orderId: "not-a-real-id", status: "delivered" });
    expect(result.ok).toBe(false);
  });

  it("rejects the update when the caller is not authenticated, without touching the order", async () => {
    // Do NOT import isAdminAuthenticated statically at the top of the file: this
    // describe block's sibling tests (and Task 7/8's) call vi.resetModules() in
    // beforeEach, so a module-scope import would bind to a stale mock instance
    // from an earlier reset. Import it dynamically, in the same tick as "./actions",
    // so both come from the same fresh module evaluation.
    const { createOrderAction, updateFulfillmentStatusAction, orderStore } = await import("./actions");
    const { isAdminAuthenticated } = await import("@/lib/admin/session");
    const created = await createOrderAction({ items: [{ slug: "hubspot-crm", quantity: 1 }], couponCode: null, customer: CUSTOMER, paymentMethod: "paypal" });
    if (!created.ok) throw new Error("setup failed");
    vi.mocked(isAdminAuthenticated).mockResolvedValueOnce(false);
    const result = await updateFulfillmentStatusAction({ orderId: created.orderId, status: "delivered" });
    expect(result.ok).toBe(false);
    const stillPending = await orderStore.getOrder(created.orderId);
    expect(stillPending?.fulfillmentStatus).toBe("awaiting_payment");
  });
});
```

(`lib/orders/actions.ts` does not currently re-export `orderStore` — add a re-export (`export { orderStore } from "./store";`) for this last test, since it needs to read the order back through the same store instance `createOrderAction`/`updateFulfillmentStatusAction` use.)

- [ ] **Step 2: Run to verify failure, implement, verify pass**

Run: `npx vitest run lib/orders/actions.test.ts`

Implement `updateFulfillmentStatusAction`: `if (!(await isAdminAuthenticated())) return { ok: false, error: "Not authenticated." };` then `const order = await orderStore.updateFulfillmentStatus(orderId, status); return order ? { ok: true } : { ok: false, error: "Order not found." };`.

- [ ] **Step 3: Implement `components/admin/OrdersTable.tsx`**

Minimal `useReactTable` setup over the already-filtered `orders` prop (filtering happens server-side in Step 5, so this component does not need its own text filter UI — just column rendering, and sorting is a reasonable nice-to-have if trivial with the already-imported dependency, but not required).

- [ ] **Step 4: Implement `components/admin/FulfillmentControl.tsx`**

`"use client"`, `useTransition` wrapping the call to `updateFulfillmentStatusAction`, then `router.refresh()` on success so the detail page's server-rendered status updates.

- [ ] **Step 5: Implement `app/admin/(protected)/orders/page.tsx`**

Reads `searchParams` (`q`, `status`, `dateFrom`, `dateTo`), calls `orderStore.listOrders({ query: q, paymentStatus: status, dateFrom, dateTo })`, renders a small filter `<form method="get">` (plain GET query-string filtering needs no client state) above `OrdersTable`.

- [ ] **Step 6: Implement `app/admin/(protected)/orders/[orderId]/page.tsx`**

`notFound()` if the order doesn't exist. Renders the order's full detail: `<ConfirmationDocument order={order} variant="admin" />` for the customer/billing/items/totals/payment view (satisfies the spec's "order confirmation records" in the admin detail page), plus `FulfillmentControl` and the raw `paymentAttempts` list (method, outcome, transactionRef, processedAt) for support/debugging.

- [ ] **Step 7: Typecheck, lint, manual check, commit**

Run: `npm run typecheck && npm run lint`

Manual check: Step 1's automated test already proves `updateFulfillmentStatusAction` rejects an unauthenticated call at the function level; additionally confirm the *page* itself is gated by logging out, visiting `/admin/orders` directly, and confirming the redirect to `/admin/login` (this exercises the layout guard from Task 10, not the action). Then, logged in: search/filter the order list by order reference, by customer email, and by payment status; open an order detail page; mark a `demo_success` order delivered and confirm the dashboard overview's numbers are unaffected (delivery is not a payment stat) while the order list shows "Delivered".

```bash
git add components/admin/OrdersTable.tsx components/admin/FulfillmentControl.tsx "app/admin/(protected)/orders" lib/orders/actions.ts lib/orders/actions.test.ts
git commit -m "feat(admin): add order search/filter, detail view and fulfillment updates"
```

---

### Task 13: Documentation, env example, and full-suite verification

**Files:**
- Modify: `README.md`
- Create: `.env.example`
- Modify: `scripts/smoke.mjs` (add the new static-shape routes only, not dynamic order IDs which don't exist until created)

**Interfaces:**
- No new code interfaces; this task wires up operational docs and runs the project's existing gate end to end.

- [ ] **Step 1: Create `.env.example`**

```
# Admin dashboard (required to reach /admin)
ADMIN_USERNAME=
ADMIN_PASSWORD=
# Generate with: openssl rand -base64 32
ADMIN_SESSION_SECRET=

# Optional: force every demo payment simulation to this outcome, overriding
# whatever the checkout UI requests (for development testing only).
# DEMO_PAYMENT_FORCE_OUTCOME=success

# Optional: where the demo order store writes its JSON file (defaults to ./.data)
# ORDERS_DATA_DIR=
```

- [ ] **Step 2: Update `README.md`**

Replace the "No database, services or environment variables are needed" line (and the top paragraph's "There is no backend, no accounts" claim) with an accurate statement: the catalogue is still static demo data, but the site now includes a demo checkout/payment-simulation flow and an admin dashboard backed by a local JSON file store (`.data/`, gitignored) — explicitly not a real payment processor or database. Document the three admin env vars (point at `.env.example`), the optional `DEMO_PAYMENT_FORCE_OUTCOME` and `ORDERS_DATA_DIR`, and a one-line note that the order store assumes a single Node process (no pm2 cluster mode) because it is a single JSON file guarded by an in-process mutex.

- [ ] **Step 3: Add the new static routes to the smoke script's documented examples**

In the README's "Route smoke test" section's example command line, add `/cart` (always 200, static shape) to the sample path list. Do not add `/checkout`, `/checkout/pay/[id]`, `/order-confirmation/[id]`, or any `/admin/*` route to `--sitemap` handling in `scripts/smoke.mjs` itself — they are intentionally not in `app/sitemap.ts` (checkout/admin pages must stay out of the public sitemap) — just confirm `/sitemap.xml` still passes its existing checks.

- [ ] **Step 4: Run the full gate**

Run: `npm run typecheck && npm run lint && npm test && npm run build`
Expected: all four pass with no new failures.

- [ ] **Step 5: Manual end-to-end pass**

With `npx next start -p 3100` running and `.env.local` set (admin vars + optionally `DEMO_PAYMENT_FORCE_OUTCOME`), walk the whole path once more top to bottom: browse → add to cart from a product page → `/cart` → `/checkout` → `/checkout/pay/[id]` (try both simulate buttons) → `/order-confirmation/[id]` (check the TEST TRANSACTION banner and print preview) → `/admin/login` → `/admin` stats → `/admin/orders` search/filter → `/admin/orders/[id]` → mark delivered.

- [ ] **Step 6: Commit**

```bash
git add README.md .env.example scripts/smoke.mjs
git commit -m "docs: document the demo checkout/admin environment and verify the full gate"
```
