/**
 * Orders saved before sample prices were marked carry no mark. For display, this
 * adds it from the catalogue where the stored amount is that product's sample
 * price today. Nothing is written back. Server-only: it reads the catalogue.
 */
import { getProduct } from "@/lib/data";
import { demoUnitPriceCents, isSamplePrice } from "@/lib/orders/pricing";
import type { Order, OrderItem } from "@/lib/orders/types";

async function marked(item: OrderItem): Promise<OrderItem> {
  if (item.samplePrice !== undefined) return item;
  const product = await getProduct(item.productSlug);
  const sample = product && isSamplePrice(product) && item.unitPriceCents === demoUnitPriceCents(product);
  return sample ? { ...item, samplePrice: true } : item;
}

/** The same order, with every item charged at a sample price marked as such. */
export async function withSamplePriceMarks(order: Order): Promise<Order> {
  return { ...order, items: await Promise.all(order.items.map(marked)) };
}
