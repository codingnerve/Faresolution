/**
 * Server-side assembly of the cart catalog (name, demo price, brand color and
 * logo for every product) from the static catalogue. Built once per server
 * process, mirroring `lib/search/get-index.ts`. The root layout passes it to
 * `CartCatalogProvider`, so every cart-aware client component reads the same
 * copy instead of re-fetching products.
 */
import { getProducts } from "@/lib/data";
import type { VendorLogo } from "@/lib/data";
import { demoUnitPriceCents, isSamplePrice } from "@/lib/orders/pricing";

export interface CartCatalogEntry {
  slug: string;
  name: string;
  brandColor: string;
  logo?: VendorLogo;
  unitPriceCents: number;
  /** The amount is a sample, not the vendor's published price. */
  samplePrice?: boolean;
}

export type CartCatalog = CartCatalogEntry[];

let cached: Promise<CartCatalog> | null = null;

export function getCartCatalog(): Promise<CartCatalog> {
  cached ??= getProducts().then((products) =>
    products.map((p) => ({
      slug: p.slug,
      name: p.name,
      brandColor: p.brandColor,
      logo: p.logo,
      unitPriceCents: demoUnitPriceCents(p),
      ...(isSamplePrice(p) && { samplePrice: true }),
    })),
  );
  return cached;
}
