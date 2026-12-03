"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { CartCatalog, CartCatalogEntry } from "@/lib/cart/catalog";

const CartCatalogContext = createContext<CartCatalog | null>(null);

/**
 * Makes the cart catalog (built once on the server in the root layout)
 * available to every cart-aware client component, so the catalog is
 * serialised into the payload once, with the layout, instead of once per
 * component that needs product name/price/brand lookups.
 */
export function CartCatalogProvider({ catalog, children }: { catalog: CartCatalog; children: ReactNode }) {
  return <CartCatalogContext.Provider value={catalog}>{children}</CartCatalogContext.Provider>;
}

/** The shared cart catalog, keyed by product slug; empty outside `CartCatalogProvider`. */
export function useCartCatalog(): ReadonlyMap<string, CartCatalogEntry> {
  const catalog = useContext(CartCatalogContext);
  return useMemo(() => new Map((catalog ?? []).map((entry) => [entry.slug, entry])), [catalog]);
}
