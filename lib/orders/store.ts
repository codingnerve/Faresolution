/**
 * File-backed order store. Server-only by construction (it uses `node:fs`):
 * one JSON file (`orders.json`) under `baseDir`, read fully, mutated, and
 * written back atomically (write to a temp file, then rename over the real
 * file, so a reader never observes a partially-written file).
 *
 * Every read-modify-write is serialized per store instance through a single
 * promise chain (`queue`): each call appends its work to the tail and waits
 * for it, so concurrent callers never race on the same in-memory read before
 * writing their change back. This assumes a single Node process (no pm2
 * cluster mode) - good enough for this demo, not a cross-process lock.
 */
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { generateOrderReference } from "@/lib/orders/reference";
import type {
  Customer,
  FulfillmentStatus,
  Order,
  OrderItem,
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

export interface OrderStats {
  totalOrders: number;
  totalCustomers: number;
  successfulTransactions: number;
  failedTransactions: number;
  pendingOrders: number;
  totalDemoSalesCents: number;
}

export function createOrderStore(baseDir: string) {
  const filePath = path.join(baseDir, "orders.json");

  // Serializes every read-modify-write against this store's file: each task
  // is chained onto the previous one so only one is ever in flight.
  let queue: Promise<unknown> = Promise.resolve();

  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = queue.then(task);
    // Swallow rejections for chaining purposes only; the real result (and its
    // rejection, if any) is still returned to the caller via `result`.
    queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async function readAll(): Promise<Order[]> {
    try {
      const raw = await readFile(filePath, "utf8");
      return JSON.parse(raw) as Order[];
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  }

  async function writeAll(orders: Order[]): Promise<void> {
    await mkdir(baseDir, { recursive: true });
    const tmpPath = `${filePath}.tmp`;
    await writeFile(tmpPath, JSON.stringify(orders, null, 2), "utf8");
    await rename(tmpPath, filePath);
  }

  function matchesFilter(order: Order, filter?: ListOrdersFilter): boolean {
    if (!filter) return true;
    if (filter.paymentStatus && order.paymentStatus !== filter.paymentStatus) return false;
    if (filter.dateFrom && order.createdAt < filter.dateFrom) return false;
    if (filter.dateTo && order.createdAt > filter.dateTo) return false;
    if (filter.query) {
      const needle = filter.query.trim().toLowerCase();
      if (needle) {
        const haystack = [order.orderReference, order.customer.name, order.customer.email]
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
      await writeAll(orders);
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

  async function recordPaymentAttempt(
    id: string,
    attempt: PaymentAttempt,
    paymentStatus: PaymentStatus,
    fulfillmentStatus: FulfillmentStatus,
  ): Promise<Order | null> {
    return enqueue(async () => {
      const orders = await readAll();
      const index = orders.findIndex((order) => order.id === id);
      if (index === -1) return null;
      const updated: Order = {
        ...orders[index],
        paymentAttempts: [...orders[index].paymentAttempts, attempt],
        paymentStatus,
        fulfillmentStatus,
        updatedAt: new Date().toISOString(),
      };
      orders[index] = updated;
      await writeAll(orders);
      return updated;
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

  async function getOrderStats(): Promise<OrderStats> {
    const orders = await listOrders();
    const totalCustomers = new Set(orders.map((order) => order.customer.email.trim().toLowerCase())).size;
    const successfulTransactions = orders.filter((order) => order.paymentStatus === "demo_success").length;
    const failedTransactions = orders.filter((order) => order.paymentStatus === "demo_failed").length;
    const pendingOrders = orders.filter((order) => order.paymentStatus === "pending").length;
    const totalDemoSalesCents = orders
      .filter((order) => order.paymentStatus === "demo_success")
      .reduce((sum, order) => sum + order.totalCents, 0);
    return {
      totalOrders: orders.length,
      totalCustomers,
      successfulTransactions,
      failedTransactions,
      pendingOrders,
      totalDemoSalesCents,
    };
  }

  return {
    createOrder,
    getOrder,
    listOrders,
    recordPaymentAttempt,
    updateFulfillmentStatus,
    getOrderStats,
  };
}

export const orderStore = createOrderStore(process.env.ORDERS_DATA_DIR?.trim() || path.join(process.cwd(), ".data"));
