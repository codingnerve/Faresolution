import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ConfirmationDocument } from "@/components/orders/ConfirmationDocument";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { orderStore } from "@/lib/orders/store";
import { buildMetadata } from "@/lib/seo";

const title = "Demo order summary";
const description =
  "The record of one test order from Faresolution's demo checkout. No real payment is made and nothing is sent.";

// One person's order: noindex and out of the sitemap, with no canonical URL to offer.
export const metadata: Metadata = {
  ...buildMetadata({ title, description, path: "/checkout", noindex: true }),
  alternates: undefined,
};

type Params = Pick<PageProps<"/order-confirmation/[orderId]">, "params">;

/**
 * Shows the customer's own details to whoever has the link: the order id is a
 * random UUID and acts as its secret. As on the pay page, an unknown id renders
 * the not-found page (with noindex) under a 200.
 */
async function OrderRecord({ params }: Params) {
  const { orderId } = await params;
  // Payment status changes: read it for each request, never into a prerender.
  await connection();
  const order = await orderStore.getOrder(orderId);
  if (!order) notFound();
  const payPath = `/checkout/pay/${order.id}`;
  // Nothing to confirm until a payment has been simulated.
  if (order.paymentStatus === "pending") redirect(payPath);
  return (
    <>
      {order.paymentStatus === "demo_failed" && (
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4 print:hidden">
          <p className="type-body text-ink">That test payment failed. Nothing was charged.</p>
          <Button href={payPath}>Try the demo payment again</Button>
        </div>
      )}
      <ConfirmationDocument order={order} variant="customer" />
    </>
  );
}

export default function OrderConfirmationPage({ params }: PageProps<"/order-confirmation/[orderId]">) {
  return (
    // Printing keeps only this page: see the `data-demo-record-page` rule in globals.css.
    <div data-demo-record-page="">
      <header className="border-b border-line bg-surface-alt print:hidden">
        <Container width="narrow" className="py-8 sm:py-12">
          <Breadcrumbs
            items={[{ label: "Home", href: "/" }, { label: "Demo cart", href: "/cart" }, { label: title }]}
          />
          <p className="type-label mt-6">Test mode</p>
          <h1 className="type-h1 mt-2 text-navy">{title}</h1>
          <p className="type-body mt-3 text-subtle">
            The result of a test order. There was no real payment, and nothing is sent.
          </p>
        </Container>
      </header>

      <Container width="narrow" className="py-10 sm:py-14 print:max-w-none print:p-0">
        <Suspense fallback={<p className="type-body text-subtle">Loading your demo order&hellip;</p>}>
          <OrderRecord params={params} />
        </Suspense>
      </Container>
    </div>
  );
}
