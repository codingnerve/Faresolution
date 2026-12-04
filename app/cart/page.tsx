import { Info } from "lucide-react";
import type { Metadata } from "next";
import { CartView } from "@/components/cart/CartView";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Container } from "@/components/ui/Container";
import { buildMetadata } from "@/lib/seo";

const title = "Cart";
const description =
  "The cart for Faresolution's demo checkout, kept in this browser. Pricing is simulated: no real purchase or payment is made.";

// Personal to each browser: noindex and out of the sitemap (crawlable, so the noindex is seen).
export const metadata: Metadata = buildMetadata({ title, description, path: "/cart", noindex: true });

/** The page frame and the test notice are static; the cart itself is client state (`CartView`). */
export default function CartPage() {
  return (
    <>
      <header className="border-b border-line bg-surface-alt">
        <Container className="py-8 sm:py-12">
          <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: title }]} />
          <h1 className="type-h1 mt-6 max-w-3xl text-navy">{title}</h1>
          <p className="type-body mt-3 max-w-2xl text-subtle">The products you added, kept in this browser only.</p>
          <aside
            aria-label="About this checkout"
            className="mt-6 flex max-w-2xl items-start gap-3 rounded-md border border-line bg-surface px-4 py-3 text-[0.8125rem] leading-5 text-subtle"
          >
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-blue" strokeWidth={2} />
            <p>
              <span className="font-medium text-ink">Test checkout.</span> Prices, discounts and tax are simulated and
              are not vendor quotes: nothing is bought, charged or delivered.
            </p>
          </aside>
        </Container>
      </header>

      <Container className="py-10 sm:py-14">
        <CartView />
      </Container>
    </>
  );
}
