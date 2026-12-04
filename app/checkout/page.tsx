import { Info } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CheckoutView } from "@/components/checkout/CheckoutView";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Container } from "@/components/ui/Container";
import { buildMetadata } from "@/lib/seo";

const title = "Demo checkout";
const description =
  "Try Faresolution's demo checkout with the products in your cart. It is a test: pricing is simulated and no real payment is taken.";

// Personal to each browser: noindex and out of the sitemap (crawlable, so the noindex is seen).
export const metadata: Metadata = buildMetadata({ title, description, path: "/checkout", noindex: true });

/** The page frame and the demo notice are static; the order form is client state (`CheckoutView`). */
export default function CheckoutPage() {
  return (
    <>
      <header className="border-b border-line bg-surface-alt">
        <Container className="py-8 sm:py-12">
          <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Demo cart", href: "/cart" }, { label: title }]} />
          <p className="type-label mt-6">Test mode</p>
          <h1 className="type-h1 mt-2 max-w-3xl text-navy">{title}</h1>
          <p className="type-body mt-3 max-w-2xl text-subtle">
            Enter contact and billing details, then choose a payment method to simulate.
          </p>
          <aside
            aria-label="About this checkout"
            className="mt-6 flex max-w-2xl items-start gap-3 rounded-md border border-line bg-surface px-4 py-3 text-[0.8125rem] leading-5 text-subtle"
          >
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-blue" strokeWidth={2} />
            <p>
              <span className="font-medium text-ink">This is a test.</span> No real payment is taken: prices are
              simulated and nothing is charged or delivered. The details you enter are saved in this demo&rsquo;s order
              store on our server, so made-up details are fine. Anyone who has your order&rsquo;s link can see the
              name, email address and billing address on it. A card payment accepts only listed test card numbers, and
              what you type there stays in your browser. Read our{" "}
              <Link href="/privacy" className="rounded-xs text-blue-ink underline underline-offset-2 hover:text-navy">
                privacy policy
              </Link>
              .
            </p>
          </aside>
        </Container>
      </header>

      <Container className="py-10 sm:py-14">
        <CheckoutView />
      </Container>
    </>
  );
}
