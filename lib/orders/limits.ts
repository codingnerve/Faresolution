/**
 * Which carts can become a demo order. Pure, and used on both sides: `/checkout`
 * explains the problem before anything is sent, and `createOrderAction` refuses
 * it again, because the action can be posted to directly.
 */
import { MAX_ITEM_QUANTITY } from "./pricing";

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
