"use client";

/**
 * The single hook later tasks use for the cart UI: combines the client-side
 * cart entries (`lib/cart/store.ts`) with the server-built catalog
 * (`useCartCatalog`) into priced lines, plus the mutators the UI needs.
 * Callers never touch the store or the catalog directly.
 */
import { useMemo } from "react";
import { useCartCatalog } from "@/components/layout/CartCatalogProvider";
import type { VendorLogo } from "@/lib/data";
import { computeOrderTotals } from "@/lib/orders/pricing";
import { addToCart, clearCart, removeFromCart, setCartQuantity, useCartEntries } from "./store";

export interface CartLine {
  slug: string;
  name: string;
  brandColor: string;
  logo?: VendorLogo;
  unitPriceCents: number;
  /** The amount is a sample, not the vendor's published price. */
  samplePrice?: boolean;
  quantity: number;
  lineTotalCents: number;
}

export interface UseCart {
  lines: CartLine[];
  itemCount: number;
  totals: (couponCode: string | null) => ReturnType<typeof computeOrderTotals>;
  add: (slug: string, quantity?: number) => void;
  setQuantity: (slug: string, quantity: number) => void;
  remove: (slug: string) => void;
  clear: () => void;
}

export function useCart(): UseCart {
  const entries = useCartEntries();
  const catalog = useCartCatalog();

  const lines = useMemo(() => {
    const result: CartLine[] = [];
    for (const entry of entries) {
      const product = catalog.get(entry.slug);
      // Drop silently: the demo catalogue changed under a stored cart entry.
      if (!product) continue;
      result.push({
        slug: product.slug,
        name: product.name,
        brandColor: product.brandColor,
        logo: product.logo,
        unitPriceCents: product.unitPriceCents,
        samplePrice: product.samplePrice,
        quantity: entry.quantity,
        lineTotalCents: product.unitPriceCents * entry.quantity,
      });
    }
    return result;
  }, [entries, catalog]);

  const itemCount = useMemo(() => lines.reduce((sum, line) => sum + line.quantity, 0), [lines]);

  const totals = useMemo(
    () => (couponCode: string | null) =>
      computeOrderTotals(
        lines.map((line) => ({ unitPriceCents: line.unitPriceCents, quantity: line.quantity })),
        couponCode,
      ),
    [lines],
  );

  return {
    lines,
    itemCount,
    totals,
    add: addToCart,
    setQuantity: setCartQuantity,
    remove: removeFromCart,
    clear: clearCart,
  };
}
