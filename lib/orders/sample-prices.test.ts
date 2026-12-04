import { describe, expect, it } from "vitest";
import { withSamplePriceMarks } from "@/lib/orders/sample-prices";
import type { Order, OrderItem } from "@/lib/orders/types";

const item = (productSlug: string, unitPriceCents: number, samplePrice?: boolean): OrderItem => ({
  productSlug,
  productName: productSlug,
  unitPriceCents,
  quantity: 1,
  ...(samplePrice !== undefined && { samplePrice }),
});

const order = (items: OrderItem[]) => ({ id: "order-1", items }) as Order;

const marks = async (items: OrderItem[]) => (await withSamplePriceMarks(order(items))).items.map((i) => i.samplePrice);

describe("withSamplePriceMarks", () => {
  it("marks an older order's items that were charged at a sample price", async () => {
    await expect(marks([item("outreach", 4900), item("n8n", 2000)])).resolves.toEqual([true, true]);
  });

  it("leaves published prices, other amounts and products no longer listed unmarked", async () => {
    await expect(
      marks([item("hubspot-crm", 2000), item("outreach", 1234), item("no-such-product", 4900)]),
    ).resolves.toEqual([undefined, undefined, undefined]);
  });

  it("keeps a mark stored with the order, and does not change the order it was given", async () => {
    await expect(marks([item("hubspot-crm", 4900, true)])).resolves.toEqual([true]);
    const original = order([item("outreach", 4900)]);
    await withSamplePriceMarks(original);
    expect(original.items[0]).not.toHaveProperty("samplePrice");
  });
});
