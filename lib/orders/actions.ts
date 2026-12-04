"use server";

/**
 * Server Actions of the demo checkout. Each one is a public POST endpoint, so
 * its argument is treated as unknown data whatever its TypeScript type says,
 * and every refusal is returned (never thrown) with a message the page can show.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { isAdminAuthenticated } from "@/lib/admin/session";
import { getProduct } from "@/lib/data";
import {
  findOrderLinesProblem,
  isClosedToPayment,
  MAX_ORDER_LINES,
  ORDER_LINES_MESSAGES,
  PAYMENT_LIMIT_MESSAGE,
} from "@/lib/orders/limits";
import { computeOrderTotals, DEMO_COUPON_CODE, demoUnitPriceCents, isSamplePrice } from "@/lib/orders/pricing";
import { withoutCustomer } from "@/lib/orders/redact";
import { generateTransactionRef } from "@/lib/orders/reference";
import { orderStore } from "@/lib/orders/store";
import type {
  FulfillmentStatus,
  Order,
  OrderItem,
  PaymentMethod,
  PaymentOutcome,
  PaymentStatus,
} from "@/lib/orders/types";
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

export interface UpdateFulfillmentRequest {
  orderId: string;
  status: FulfillmentStatus;
}

export type UpdateFulfillmentResult = { ok: true } | { ok: false; error: string };

export interface ResolvePaymentRequest {
  orderId: string;
  result: Exclude<PaymentOutcome, "pending">;
}

export type ResolvePaymentResult = { ok: true } | { ok: false; error: string };

const PAYMENT_METHODS = ["card", "paypal", "razorpay"] as const satisfies readonly PaymentMethod[];
const MAX_COUPON_LENGTH = 64;
const MAX_SLUG_LENGTH = 100;
const PAYMENT_OUTCOMES = ["success", "failure", "pending"] as const satisfies readonly PaymentOutcome[];
const RESOLUTIONS = ["success", "failure"] as const satisfies readonly ResolvePaymentRequest["result"][];
const STATUS_AFTER = {
  success: "demo_success",
  failure: "demo_failed",
  pending: "demo_pending",
} as const satisfies Record<PaymentOutcome, PaymentStatus>;
const MAX_ORDER_ID_LENGTH = 64;
const FULFILLMENT_STATUSES = ["awaiting_payment", "processing", "delivered"] as const satisfies readonly FulfillmentStatus[];

const INVALID_REQUEST = "We couldn't read that order. Reload the page and try again.";
const UNKNOWN_PRODUCT = "A product in your cart is no longer available. Review your cart and try again.";
const SAVE_FAILED = "We couldn't save your demo order. Please try again.";
const INVALID_PAYMENT = "We couldn't read that demo payment. Reload the page and try again.";
const ORDER_NOT_FOUND = "Order not found.";
const PAYMENT_NOT_SAVED = "We couldn't record your demo payment. Please try again.";
const NOT_AUTHENTICATED = "Not authenticated.";
const INVALID_UPDATE = "We couldn't read that update. Reload the page and try again.";
const NEVER_AWAITING = "Only the demo payment sets Awaiting payment. Choose Processing or Delivered.";
const NOT_PAID = "Fulfillment can only be changed once the demo payment has succeeded.";
const UPDATE_NOT_SAVED = "We couldn't save that demo fulfillment status. Please try again.";
const NOT_PENDING = "Only a pending demo payment can be confirmed or failed. This order is not pending.";
const RESOLUTION_NOT_SAVED = "We couldn't save that demo payment result. Please try again.";

// Only the keys named here are read: a client-sent price, name or total is dropped.
const requestSchema = z.object({
  items: z.unknown(),
  couponCode: z.string().max(MAX_COUPON_LENGTH).nullable(),
  customer: z.unknown(),
  paymentMethod: z.enum(PAYMENT_METHODS),
});

const linesSchema = z.array(z.object({ slug: z.string().max(MAX_SLUG_LENGTH), quantity: z.number() }));

const orderIdSchema = z.string().min(1).max(MAX_ORDER_ID_LENGTH);

const fulfillmentSchema = z.object({ orderId: orderIdSchema, status: z.enum(FULFILLMENT_STATUSES) });

const paymentSchema = z.object({
  orderId: orderIdSchema,
  requestedOutcome: z.enum(PAYMENT_OUTCOMES),
});

const resolutionSchema = z.object({ orderId: orderIdSchema, result: z.enum(RESOLUTIONS) });

function refuse(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

/**
 * Logs a failure by a fixed message and the error's name and code only. The
 * error itself is never printed: its message or properties can quote order data.
 */
function logFailure(message: string, error: unknown): void {
  const { name, code } = (error ?? {}) as { name?: unknown; code?: unknown };
  const kind = [name, code].filter((part) => typeof part === "string").join(", ");
  console.error(`${message} (${kind || "unknown error"})`);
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
        ...(isSamplePrice(product) && { samplePrice: true }),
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
    logFailure("createOrderAction: the demo order could not be saved", error);
    return refuse(SAVE_FAILED);
  }
}

/**
 * Runs one simulated payment for an order. The client names the order and
 * proposes a scenario; the server runs it through the simulator and stores the
 * result. An order that already succeeded, or whose payment is waiting to be
 * confirmed, is returned as it is; an unpaid one that has used all its attempts
 * is refused.
 */
export async function payOrderAction(input: PayOrderRequest): Promise<PayOrderResult> {
  const request = paymentSchema.safeParse(input);
  if (!request.success) return refuse(INVALID_PAYMENT);
  const { orderId, requestedOutcome } = request.data;

  try {
    const order = await orderStore.getOrder(orderId);
    if (!order) return refuse(ORDER_NOT_FOUND);
    if (isClosedToPayment(order)) return { ok: true, order: withoutCustomer(order) };

    const method = order.paymentMethod;
    const { outcome, transactionRef, processedAt } = simulatePayment({ method, requestedOutcome });
    const recorded = await orderStore.recordPaymentAttempt(
      order.id,
      { id: randomUUID(), method, outcome, transactionRef, processedAt },
      STATUS_AFTER[outcome],
      outcome === "success" ? "processing" : "awaiting_payment",
    );
    if (recorded.outcome === "not-found") return refuse(ORDER_NOT_FOUND);
    if (recorded.outcome === "attempt-limit") return refuse(PAYMENT_LIMIT_MESSAGE);
    return { ok: true, order: withoutCustomer(recorded.order) };
  } catch (error) {
    logFailure("payOrderAction: the demo payment could not be recorded", error);
    return refuse(PAYMENT_NOT_SAVED);
  }
}

/**
 * Confirms or fails a pending demo payment, for the signed-in admin. It records
 * one more attempt with a new mock transaction reference. This is the admin's own
 * decision, so it does not go through the simulator or its forced outcome.
 */
export async function resolvePaymentAction(input: ResolvePaymentRequest): Promise<ResolvePaymentResult> {
  // First: this endpoint is reachable by anyone, whatever page they are on.
  if (!(await isAdminAuthenticated())) return refuse(NOT_AUTHENTICATED);
  const request = resolutionSchema.safeParse(input);
  if (!request.success) return refuse(INVALID_UPDATE);
  const { orderId, result } = request.data;

  try {
    // Read only for its payment method, which never changes. The store checks the status under its lock.
    const order = await orderStore.getOrder(orderId);
    if (!order) return refuse(ORDER_NOT_FOUND);
    const method = order.paymentMethod;
    const { outcome } = await orderStore.resolvePendingPayment(
      order.id,
      {
        id: randomUUID(),
        method,
        outcome: result,
        transactionRef: generateTransactionRef(method),
        processedAt: new Date().toISOString(),
      },
      STATUS_AFTER[result],
    );
    if (outcome === "not-found") return refuse(ORDER_NOT_FOUND);
    if (outcome === "not-pending") return refuse(NOT_PENDING);
    return { ok: true };
  } catch (error) {
    logFailure("resolvePaymentAction: the demo payment result could not be saved", error);
    return refuse(RESOLUTION_NOT_SAVED);
  }
}

/**
 * Sets how far a paid demo order has been "delivered", for the signed-in admin.
 * A paid order moves between Processing and Delivered (so a mistaken mark can be
 * undone); it never returns to Awaiting payment, and an unpaid or failed order
 * cannot be changed at all. Nothing is sent to anyone.
 */
export async function updateFulfillmentStatusAction(input: UpdateFulfillmentRequest): Promise<UpdateFulfillmentResult> {
  // First: this endpoint is reachable by anyone, whatever page they are on.
  if (!(await isAdminAuthenticated())) return refuse(NOT_AUTHENTICATED);
  const request = fulfillmentSchema.safeParse(input);
  if (!request.success) return refuse(INVALID_UPDATE);
  const { orderId, status } = request.data;
  if (status === "awaiting_payment") return refuse(NEVER_AWAITING);

  try {
    const { outcome } = await orderStore.updatePaidOrderFulfillment(orderId, status);
    if (outcome === "not-found") return refuse(ORDER_NOT_FOUND);
    if (outcome === "not-paid") return refuse(NOT_PAID);
    return { ok: true };
  } catch (error) {
    logFailure("updateFulfillmentStatusAction: the demo fulfillment status could not be saved", error);
    return refuse(UPDATE_NOT_SAVED);
  }
}
