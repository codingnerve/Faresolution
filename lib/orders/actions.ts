"use server";

/**
 * Server Actions of the demo checkout. Each one is a public POST endpoint, so
 * its argument is treated as unknown data whatever its TypeScript type says,
 * and every refusal is returned (never thrown) with a message the page can show.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getProduct } from "@/lib/data";
import { findOrderLinesProblem, MAX_ORDER_LINES, ORDER_LINES_MESSAGES } from "@/lib/orders/limits";
import { computeOrderTotals, DEMO_COUPON_CODE, demoUnitPriceCents } from "@/lib/orders/pricing";
import { withoutCustomer } from "@/lib/orders/redact";
import { orderStore } from "@/lib/orders/store";
import type { Order, OrderItem, PaymentMethod, PaymentOutcome } from "@/lib/orders/types";
import { simulatePayment } from "@/lib/payments/simulate";
import { checkoutSchema, HONEYPOT_ERROR, HONEYPOT_FIELD, type CheckoutValues } from "@/lib/validation";

export interface CreateOrderRequest {
  items: { slug: string; quantity: number }[];
  couponCode: string | null;
  customer: CheckoutValues;
  paymentMethod: PaymentMethod;
}

export type CreateOrderResult = { ok: true; orderId: string } | { ok: false; error: string };

export interface PayOrderRequest {
  orderId: string;
  /** Only a proposal: `lib/payments/simulate.ts` decides the outcome. */
  requestedOutcome: PaymentOutcome;
}

/** The returned order carries no customer details (see `lib/orders/redact.ts`). */
export type PayOrderResult = { ok: true; order: Order } | { ok: false; error: string };

const PAYMENT_METHODS = ["paypal", "razorpay"] as const satisfies readonly PaymentMethod[];
const MAX_COUPON_LENGTH = 64;
const MAX_SLUG_LENGTH = 100;
const PAYMENT_OUTCOMES = ["success", "failure"] as const satisfies readonly PaymentOutcome[];
const MAX_ORDER_ID_LENGTH = 64;

const INVALID_REQUEST = "We couldn't read that order. Reload the page and try again.";
const UNKNOWN_PRODUCT = "A product in your cart is no longer available. Review your cart and try again.";
const SAVE_FAILED = "We couldn't save your demo order. Please try again.";
const INVALID_PAYMENT = "We couldn't read that demo payment. Reload the page and try again.";
const ORDER_NOT_FOUND = "Order not found.";
const PAYMENT_NOT_SAVED = "We couldn't record your demo payment. Please try again.";

// Only the keys named here are read: a client-sent price, name or total is dropped.
const requestSchema = z.object({
  items: z.unknown(),
  couponCode: z.string().max(MAX_COUPON_LENGTH).nullable(),
  customer: z.unknown(),
  paymentMethod: z.enum(PAYMENT_METHODS),
});

const linesSchema = z.array(z.object({ slug: z.string().max(MAX_SLUG_LENGTH), quantity: z.number() }));

const paymentSchema = z.object({
  orderId: z.string().min(1).max(MAX_ORDER_ID_LENGTH),
  requestedOutcome: z.enum(PAYMENT_OUTCOMES),
});

function refuse(error: string): { ok: false; error: string } {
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

/**
 * Runs one simulated payment for an order. The client names the order and
 * proposes a scenario; the server runs it through the simulator and stores the
 * result. An order that already succeeded is returned as it is.
 */
export async function payOrderAction(input: PayOrderRequest): Promise<PayOrderResult> {
  const request = paymentSchema.safeParse(input);
  if (!request.success) return refuse(INVALID_PAYMENT);
  const { orderId, requestedOutcome } = request.data;

  try {
    const order = await orderStore.getOrder(orderId);
    if (!order) return refuse(ORDER_NOT_FOUND);
    if (order.paymentStatus === "demo_success") return { ok: true, order: withoutCustomer(order) };

    const method = order.paymentMethod;
    const { outcome, transactionRef, processedAt } = simulatePayment({ method, requestedOutcome });
    const succeeded = outcome === "success";
    const updated = await orderStore.recordPaymentAttempt(
      order.id,
      { id: randomUUID(), method, outcome, transactionRef, processedAt },
      succeeded ? "demo_success" : "demo_failed",
      succeeded ? "processing" : "awaiting_payment",
    );
    if (!updated) return refuse(ORDER_NOT_FOUND);
    return { ok: true, order: withoutCustomer(updated) };
  } catch (error) {
    console.error("payOrderAction: the demo payment could not be recorded", error);
    return refuse(PAYMENT_NOT_SAVED);
  }
}
