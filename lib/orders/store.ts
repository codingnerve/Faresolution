/**
 * File-backed order store. Server-only by construction (it uses `node:fs`):
 * one JSON file (`orders.json`) under `baseDir`, read fully, mutated, and
 * written back atomically (write to a uniquely-named temp file, then rename
 * over the real file, so a reader never observes a partially-written file).
 *
 * Every read-modify-write is serialized through a promise chain keyed by the
 * store's resolved directory on `globalThis` (not a plain module-scope
 * variable): each call chains its work onto the tail for that directory and
 * waits for it, so concurrent callers never race on the same in-memory read
 * before writing their change back. Keying the lock on `globalThis` (rather
 * than a closure variable) means two independently-evaluated copies of this
 * module in the same process - e.g. Next.js dev/HMR re-evaluating it - still
 * share one lock per directory instead of each getting its own, unaware of
 * the other's in-flight write. The temp file name is also unique per write
 * attempt (pid + random id) as a second line of defense: if two unserialized
 * writers ever did race, one update would be lost rather than the file being
 * corrupted or a rename racing an ENOENT. This assumes a single Node process
 * (no pm2 cluster mode) - good enough for this demo, not a cross-process lock.
 *
 * The file is bounded (see `lib/orders/limits.ts`): it keeps at most
 * `MAX_STORED_ORDERS` orders and each order `MAX_PAYMENT_ATTEMPTS` attempts,
 * plus the one that settles a payment left pending at that limit.
 * It holds personal data, so what the store creates is readable by its own user
 * only, and an unreadable file is reported without quoting it.
 */
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { hasUsedAllPaymentAttempts, isClosedToPayment, MAX_STORED_ORDERS } from "@/lib/orders/limits";
import { generateOrderReference } from "@/lib/orders/reference";
import type {
  Customer,
  FulfillmentStatus,
  Order,
  OrderItem,
  PaidFulfillmentStatus,
  PaymentAttempt,
  PaymentMethod,
  PaymentStatus,
} from "@/lib/orders/types";

export interface CreateOrderInput {
  customer: Customer;
  items: OrderItem[];
  couponCode: string | null;
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
  paymentMethod: PaymentMethod;
}

export interface ListOrdersFilter {
  query?: string;
  paymentStatus?: PaymentStatus;
  dateFrom?: string;
  dateTo?: string;
}

export type PaidFulfillmentUpdate = { outcome: "updated"; order: Order } | { outcome: "not-found" | "not-paid" };

/** "ok" carries the order as it now stands: with the new attempt, or untouched if it was closed to payment. */
export type PaymentRecord = { outcome: "ok"; order: Order } | { outcome: "not-found" } | { outcome: "attempt-limit" };

export type PendingResolution = { outcome: "resolved"; order: Order } | { outcome: "not-found" | "not-pending" };

/**
 * `orders.json` is not valid JSON. It deliberately carries neither the parse
 * error's message nor the error itself: both quote the file, and whatever is
 * thrown here can end up in the server log.
 */
export class OrderFileError extends Error {
  readonly code = "ORDER_FILE_CORRUPT";
  constructor() {
    super("The demo order file could not be parsed.");
    this.name = "OrderFileError";
  }
}

export interface OrderStats {
  totalOrders: number;
  totalCustomers: number;
  successfulTransactions: number;
  failedTransactions: number;
  /** No payment submitted yet. */
  awaitingPaymentOrders: number;
  /** A payment submitted and waiting to be confirmed. */
  pendingPayments: number;
  totalDemoSalesCents: number;
}

// Per-directory write locks, kept on `globalThis` rather than a module-scope
// variable so that two independent evaluations of this module in the same
// process (e.g. Next.js dev/HMR reloading it) still serialize against the
// same lock for a given directory instead of racing each other.
interface OrderStoreGlobals {
  __fresolutionOrderStoreLocks?: Map<string, Promise<unknown>>;
}

function getLockMap(): Map<string, Promise<unknown>> {
  const globals = globalThis as unknown as OrderStoreGlobals;
  if (!globals.__fresolutionOrderStoreLocks) {
    globals.__fresolutionOrderStoreLocks = new Map();
  }
  return globals.__fresolutionOrderStoreLocks;
}

/**
 * `orders` cut down to `MAX_STORED_ORDERS`, in their stored order. The oldest
 * orders without a successful demo payment go first, then the oldest successful
 * ones. `keepId` (the order being created) is never dropped.
 */
function withinCapacity(orders: Order[], keepId: string): Order[] {
  const excess = orders.length - MAX_STORED_ORDERS;
  if (excess <= 0) return orders;
  const paid = (order: Order) => Number(order.paymentStatus === "demo_success");
  const dropped = new Set(
    orders
      .filter((order) => order.id !== keepId)
      // Stable, so orders created in the same millisecond go in the order they were written.
      .sort((a, b) => paid(a) - paid(b) || a.createdAt.localeCompare(b.createdAt))
      .slice(0, excess),
  );
  return orders.filter((order) => !dropped.has(order));
}

/** A date-only `YYYY-MM-DD` upper bound means "through the end of that day". */
function endOfDayBound(dateTo: string): string {
  return dateTo.includes("T") ? dateTo : `${dateTo}T23:59:59.999Z`;
}

export function createOrderStore(baseDir: string) {
  const resolvedDir = path.resolve(baseDir);
  const filePath = path.join(resolvedDir, "orders.json");
  const lockKey = resolvedDir;

  // Serializes every read-modify-write against this directory's file: each
  // task is chained onto the previous one (looked up/stored by `lockKey` on
  // the shared global map) so only one is ever in flight per directory.
  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const locks = getLockMap();
    const previous = locks.get(lockKey) ?? Promise.resolve();
    const result = previous.then(task);
    // Swallow rejections for chaining purposes only; the real result (and its
    // rejection, if any) is still returned to the caller via `result`.
    locks.set(
      lockKey,
      result.then(
        () => undefined,
        () => undefined,
      ),
    );
    return result;
  }

  async function readAll(): Promise<Order[]> {
    let raw: string;
    try {
      raw = await readFile(filePath, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    try {
      return JSON.parse(raw) as Order[];
    } catch {
      throw new OrderFileError();
    }
  }

  async function writeAll(orders: Order[]): Promise<void> {
    // Owner only. The modes apply to what is created here; a directory that
    // already exists is left as it is.
    await mkdir(resolvedDir, { recursive: true, mode: 0o700 });
    // Unique per write attempt (not just `${filePath}.tmp`): a second line of
    // defense so that even an unserialized race (e.g. a stray second lock)
    // loses one update instead of corrupting the file or racing a rename.
    const tmpPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
    try {
      // The new file replaces the old one, so it is the temp file's mode that lasts.
      await writeFile(tmpPath, JSON.stringify(orders, null, 2), { encoding: "utf8", mode: 0o600, flag: "wx" });
      await rename(tmpPath, filePath);
    } catch (error) {
      // A leftover would be a stray copy of everyone's details. The first error is the one to report.
      await rm(tmpPath, { force: true }).catch(() => {});
      throw error;
    }
  }

  function matchesFilter(order: Order, filter?: ListOrdersFilter): boolean {
    if (!filter) return true;
    if (filter.paymentStatus && order.paymentStatus !== filter.paymentStatus) return false;
    if (filter.dateFrom && order.createdAt < filter.dateFrom) return false;
    if (filter.dateTo && order.createdAt > endOfDayBound(filter.dateTo)) return false;
    if (filter.query) {
      const needle = filter.query.trim().toLowerCase();
      if (needle) {
        const haystack = [
          order.orderReference,
          order.customer.name,
          order.customer.email,
          ...order.paymentAttempts.map((attempt) => attempt.transactionRef),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
    }
    return true;
  }

  async function createOrder(input: CreateOrderInput): Promise<Order> {
    return enqueue(async () => {
      const orders = await readAll();
      const now = new Date().toISOString();
      const id = randomUUID();
      const order: Order = {
        id,
        orderReference: generateOrderReference(),
        customer: input.customer,
        items: input.items,
        couponCode: input.couponCode,
        subtotalCents: input.subtotalCents,
        discountCents: input.discountCents,
        taxCents: input.taxCents,
        totalCents: input.totalCents,
        paymentMethod: input.paymentMethod,
        paymentStatus: "pending",
        paymentAttempts: [],
        fulfillmentStatus: "awaiting_payment",
        confirmationPath: `/order-confirmation/${id}`,
        createdAt: now,
        updatedAt: now,
      };
      orders.push(order);
      await writeAll(withinCapacity(orders, order.id));
      return order;
    });
  }

  async function getOrder(id: string): Promise<Order | null> {
    return enqueue(async () => {
      const orders = await readAll();
      return orders.find((order) => order.id === id) ?? null;
    });
  }

  async function listOrders(filter?: ListOrdersFilter): Promise<Order[]> {
    return enqueue(async () => {
      const orders = await readAll();
      // Tie-break equal timestamps by insertion order (later write = newer),
      // so "newest first" stays deterministic even when two orders land in
      // the same millisecond.
      return orders
        .map((order, index) => ({ order, index }))
        .filter((entry) => matchesFilter(entry.order, filter))
        .sort((a, b) => {
          if (a.order.createdAt !== b.order.createdAt) return a.order.createdAt < b.order.createdAt ? 1 : -1;
          return b.index - a.index;
        })
        .map((entry) => entry.order);
    });
  }

  /**
   * Appends an attempt and sets both statuses. An order that has succeeded, or
   * is waiting for its payment to be confirmed, is closed to further payments:
   * it is returned untouched and nothing is written. An unpaid order that has
   * used all its attempts is refused. Both checks run under the write lock, so
   * of several concurrent successes only the first is kept, and concurrent calls
   * cannot pass the limit together.
   */
  async function recordPaymentAttempt(
    id: string,
    attempt: PaymentAttempt,
    paymentStatus: PaymentStatus,
    fulfillmentStatus: FulfillmentStatus,
  ): Promise<PaymentRecord> {
    return enqueue(async () => {
      const orders = await readAll();
      const index = orders.findIndex((order) => order.id === id);
      if (index === -1) return { outcome: "not-found" };
      if (isClosedToPayment(orders[index])) return { outcome: "ok", order: orders[index] };
      if (hasUsedAllPaymentAttempts(orders[index])) return { outcome: "attempt-limit" };
      const updated: Order = {
        ...orders[index],
        paymentAttempts: [...orders[index].paymentAttempts, attempt],
        paymentStatus,
        fulfillmentStatus,
        updatedAt: new Date().toISOString(),
      };
      orders[index] = updated;
      await writeAll(orders);
      return { outcome: "ok", order: updated };
    });
  }

  /**
   * Settles a payment that is waiting to be confirmed, appending the attempt that
   * settled it, and refuses any other order. The status is read under the write
   * lock, so of several concurrent resolutions only the first is kept. The
   * customer's attempt limit does not apply: a pending order must be settleable.
   */
  async function resolvePendingPayment(
    id: string,
    attempt: PaymentAttempt,
    paymentStatus: "demo_success" | "demo_failed",
  ): Promise<PendingResolution> {
    return enqueue(async () => {
      const orders = await readAll();
      const index = orders.findIndex((order) => order.id === id);
      if (index === -1) return { outcome: "not-found" };
      if (orders[index].paymentStatus !== "demo_pending") return { outcome: "not-pending" };
      const updated: Order = {
        ...orders[index],
        paymentAttempts: [...orders[index].paymentAttempts, attempt],
        paymentStatus,
        fulfillmentStatus: paymentStatus === "demo_success" ? "processing" : "awaiting_payment",
        updatedAt: new Date().toISOString(),
      };
      orders[index] = updated;
      await writeAll(orders);
      return { outcome: "resolved", order: updated };
    });
  }

  async function updateFulfillmentStatus(id: string, status: FulfillmentStatus): Promise<Order | null> {
    return enqueue(async () => {
      const orders = await readAll();
      const index = orders.findIndex((order) => order.id === id);
      if (index === -1) return null;
      const updated: Order = {
        ...orders[index],
        fulfillmentStatus: status,
        updatedAt: new Date().toISOString(),
      };
      orders[index] = updated;
      await writeAll(orders);
      return updated;
    });
  }

  /**
   * Sets the fulfillment status of an order whose demo payment succeeded, and
   * refuses any other. The payment status is read under the write lock, so the
   * decision cannot be overtaken by another write. Setting the status an order
   * already has writes nothing.
   */
  async function updatePaidOrderFulfillment(id: string, status: PaidFulfillmentStatus): Promise<PaidFulfillmentUpdate> {
    return enqueue(async () => {
      const orders = await readAll();
      const index = orders.findIndex((order) => order.id === id);
      if (index === -1) return { outcome: "not-found" };
      const current = orders[index];
      if (current.paymentStatus !== "demo_success") return { outcome: "not-paid" };
      if (current.fulfillmentStatus === status) return { outcome: "updated", order: current };
      const updated: Order = { ...current, fulfillmentStatus: status, updatedAt: new Date().toISOString() };
      orders[index] = updated;
      await writeAll(orders);
      return { outcome: "updated", order: updated };
    });
  }

  async function getOrderStats(): Promise<OrderStats> {
    const orders = await listOrders();
    const totalCustomers = new Set(orders.map((order) => order.customer.email.trim().toLowerCase())).size;
    const successfulTransactions = orders.filter((order) => order.paymentStatus === "demo_success").length;
    const failedTransactions = orders.filter((order) => order.paymentStatus === "demo_failed").length;
    const awaitingPaymentOrders = orders.filter((order) => order.paymentStatus === "pending").length;
    const pendingPayments = orders.filter((order) => order.paymentStatus === "demo_pending").length;
    const totalDemoSalesCents = orders
      .filter((order) => order.paymentStatus === "demo_success")
      .reduce((sum, order) => sum + order.totalCents, 0);
    return {
      totalOrders: orders.length,
      totalCustomers,
      successfulTransactions,
      failedTransactions,
      awaitingPaymentOrders,
      pendingPayments,
      totalDemoSalesCents,
    };
  }

  return {
    createOrder,
    getOrder,
    listOrders,
    recordPaymentAttempt,
    resolvePendingPayment,
    updateFulfillmentStatus,
    updatePaidOrderFulfillment,
    getOrderStats,
  };
}

export const orderStore = createOrderStore(process.env.ORDERS_DATA_DIR?.trim() || path.join(process.cwd(), ".data"));
