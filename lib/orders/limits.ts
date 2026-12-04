/**
 * The demo checkout's limits. Pure, and safe on both sides. Cart limits:
 * `/checkout` explains the problem before anything is sent, and
 * `createOrderAction` refuses it again, because the action can be posted to
 * directly. Store limits: the checkout is public and unauthenticated and every
 * request reads the whole order file, so `lib/orders/store.ts` keeps it bounded.
 */
import { MAX_ITEM_QUANTITY } from "./pricing";
import type { PaymentStatus } from "./types";

/** Most orders the demo store keeps; creating one beyond this drops an older one. */
export const MAX_STORED_ORDERS = 500;

/**
 * Most simulated payments the customer can bring one order to, successful or not.
 * The admin settling a pending one is not held to it, so an order can end with one more.
 */
export const MAX_PAYMENT_ATTEMPTS = 10;

export const PAYMENT_LIMIT_MESSAGE = `This demo order has reached its limit of ${MAX_PAYMENT_ATTEMPTS} payment attempts. Please start a new order to try again.`;

/**
 * True once a payment has succeeded or is waiting to be confirmed: there is
 * nothing more for the customer to pay, and no further attempt is recorded.
 */
export function isClosedToPayment(order: { paymentStatus: PaymentStatus }): boolean {
  return order.paymentStatus === "demo_success" || order.paymentStatus === "demo_pending";
}

/** True when no further payment can be recorded against an unpaid order. */
export function hasUsedAllPaymentAttempts(order: { paymentAttempts: readonly unknown[] }): boolean {
  return order.paymentAttempts.length >= MAX_PAYMENT_ATTEMPTS;
}

/** Most distinct products one demo order may hold. */
export const MAX_ORDER_LINES = 50;

export type OrderLinesProblem = "empty" | "too-many-lines" | "invalid-quantity" | "duplicate";

export const ORDER_LINES_MESSAGES: Record<OrderLinesProblem, string> = {
  empty: "Your cart is empty, so there is nothing to order.",
  "too-many-lines": `A demo order can hold at most ${MAX_ORDER_LINES} products.`,
  "invalid-quantity": `Each quantity must be a whole number from 1 to ${MAX_ITEM_QUANTITY}.`,
  duplicate: "The same product is listed twice.",
};

/** The first reason these lines cannot be ordered, or `null` when they can. */
export function findOrderLinesProblem(
  lines: readonly { slug: string; quantity: number }[],
): OrderLinesProblem | null {
  if (lines.length === 0) return "empty";
  if (lines.length > MAX_ORDER_LINES) return "too-many-lines";
  const validQuantity = (quantity: number) =>
    Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_ITEM_QUANTITY;
  if (!lines.every((line) => validQuantity(line.quantity))) return "invalid-quantity";
  if (new Set(lines.map((line) => line.slug)).size !== lines.length) return "duplicate";
  return null;
}
