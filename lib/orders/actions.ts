"use server";

/**
 * Server Actions of the demo checkout. Each one is a public POST endpoint, so
 * its argument is treated as unknown data whatever its TypeScript type says,
 * and every refusal is returned (never thrown) with a message the page can show.
 */
import { z } from "zod";
import { getProduct } from "@/lib/data";
import { findOrderLinesProblem, MAX_ORDER_LINES, ORDER_LINES_MESSAGES } from "@/lib/orders/limits";
import { computeOrderTotals, DEMO_COUPON_CODE, demoUnitPriceCents } from "@/lib/orders/pricing";
import { orderStore } from "@/lib/orders/store";
import type { OrderItem, PaymentMethod } from "@/lib/orders/types";
import { checkoutSchema, HONEYPOT_ERROR, HONEYPOT_FIELD, type CheckoutValues } from "@/lib/validation";

export interface CreateOrderRequest {
  items: { slug: string; quantity: number }[];
  couponCode: string | null;
  customer: CheckoutValues;
  paymentMethod: PaymentMethod;
}

export type CreateOrderResult = { ok: true; orderId: string } | { ok: false; error: string };

const PAYMENT_METHODS = ["paypal", "razorpay"] as const satisfies readonly PaymentMethod[];
const MAX_COUPON_LENGTH = 64;
const MAX_SLUG_LENGTH = 100;

const INVALID_REQUEST = "We couldn't read that order. Reload the page and try again.";
const UNKNOWN_PRODUCT = "A product in your cart is no longer available. Review your cart and try again.";
const SAVE_FAILED = "We couldn't save your demo order. Please try again.";

// Only the keys named here are read: a client-sent price, name or total is dropped.
const requestSchema = z.object({
  items: z.unknown(),
  couponCode: z.string().max(MAX_COUPON_LENGTH).nullable(),
  customer: z.unknown(),
  paymentMethod: z.enum(PAYMENT_METHODS),
});

const linesSchema = z.array(z.object({ slug: z.string().max(MAX_SLUG_LENGTH), quantity: z.number() }));

function refuse(error: string): CreateOrderResult {
  return { ok: false, error };
}

/**
 * Creates a pending demo order. The client says which products and how many;
 * names, prices, discount, tax and total all come from the server's catalogue.
 * Anything wrong refuses the whole order, so no line is ever silently dropped.
 */
export async function createOrderAction(input: CreateOrderRequest): Promise<CreateOrderResult> {
  const request = requestSchema.safeParse(input);
  if (!request.success) return refuse(INVALID_REQUEST);
  const { items, couponCode, paymentMethod } = request.data;

  if (!Array.isArray(items)) return refuse(INVALID_REQUEST);
  // Before looking at any line, so an oversized array costs nothing.
  if (items.length > MAX_ORDER_LINES) return refuse(ORDER_LINES_MESSAGES["too-many-lines"]);
  const lines = linesSchema.safeParse(items);
  if (!lines.success) return refuse(INVALID_REQUEST);
  const problem = findOrderLinesProblem(lines.data);
  if (problem) return refuse(ORDER_LINES_MESSAGES[problem]);

  const customer = checkoutSchema.safeParse(request.data.customer);
  if (!customer.success) {
    const honeypot = customer.error.issues.some((issue) => issue.path[0] === HONEYPOT_FIELD);
    return refuse(honeypot ? HONEYPOT_ERROR : customer.error.issues[0].message);
  }
  const { name, email, phone, billingAddress } = customer.data;

  try {
    const orderItems: OrderItem[] = [];
    for (const { slug, quantity } of lines.data) {
      const product = await getProduct(slug);
      if (!product) return refuse(UNKNOWN_PRODUCT);
      orderItems.push({
        productSlug: product.slug,
        productName: product.name,
        unitPriceCents: demoUnitPriceCents(product),
        quantity,
      });
    }
    const { couponApplied, ...totals } = computeOrderTotals(orderItems, couponCode);
    const order = await orderStore.createOrder({
      customer: { name, email, phone, billingAddress },
      items: orderItems,
      couponCode: couponApplied ? DEMO_COUPON_CODE : null,
      ...totals,
      paymentMethod,
    });
    return { ok: true, orderId: order.id };
  } catch (error) {
    console.error("createOrderAction: the demo order could not be saved", error);
    return refuse(SAVE_FAILED);
  }
}
