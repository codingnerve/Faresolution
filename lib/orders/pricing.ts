/**
 * Demo pricing for the simulated checkout. Everything here is integer cents:
 * rates are applied and immediately rounded to whole cents, never carried as
 * floating-point currency.
 */

import type { Product } from "@/lib/data/types";
import { isFreePrice, priceParts } from "@/lib/products/price";

/** Charged per unit when a product's starting price cannot be read as an amount. */
export const DEMO_FALLBACK_PRICE_CENTS = 4900;
export const DEMO_COUPON_CODE = "DEMO10";
export const DEMO_DISCOUNT_RATE = 0.1;
export const DEMO_TAX_RATE = 0.08;
export const MAX_ITEM_QUANTITY = 20;

/**
 * Per-unit demo price in cents, read from the published starting price
 * ("$10.99/user/mo" -> 1099). Free plans cost 0; anything unparseable falls
 * back to DEMO_FALLBACK_PRICE_CENTS.
 */
export function demoUnitPriceCents(product: Pick<Product, "pricing">): number {
  const price = product.pricing.startingPrice;
  if (isFreePrice(price)) return 0;
  const parts = priceParts(price);
  if (!parts) return DEMO_FALLBACK_PRICE_CENTS;
  const digits = parts.amount.replace(/^[$€£₹]/, "").replace(/,/g, "");
  if (!/^\d/.test(digits)) return DEMO_FALLBACK_PRICE_CENTS;
  return Math.round(parseFloat(digits) * 100);
}

/**
 * Subtotal, demo coupon discount, tax on the discounted subtotal, and total,
 * all in cents. The coupon code is matched case-insensitively after trimming.
 */
export function computeOrderTotals(
  items: { unitPriceCents: number; quantity: number }[],
  couponCode: string | null,
): { subtotalCents: number; discountCents: number; taxCents: number; totalCents: number; couponApplied: boolean } {
  const subtotalCents = items.reduce((sum, item) => sum + item.unitPriceCents * item.quantity, 0);
  const couponApplied = couponCode?.trim().toUpperCase() === DEMO_COUPON_CODE;
  const discountCents = couponApplied ? Math.round(subtotalCents * DEMO_DISCOUNT_RATE) : 0;
  const taxableCents = subtotalCents - discountCents;
  const taxCents = Math.round(taxableCents * DEMO_TAX_RATE);
  const totalCents = taxableCents + taxCents;
  return { subtotalCents, discountCents, taxCents, totalCents, couponApplied };
}
