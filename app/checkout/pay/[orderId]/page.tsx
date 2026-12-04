import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PaymentView } from "@/components/checkout/PaymentView";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Container } from "@/components/ui/Container";
import { isClosedToPayment } from "@/lib/orders/limits";
import { withoutCustomer } from "@/lib/orders/redact";
import { orderStore } from "@/lib/orders/store";
import { buildMetadata } from "@/lib/seo";

const title = "Demo payment";
const description =
  "The simulated payment step of Faresolution's demo checkout. It is a test: no real payment is processed.";

// One browser's order: noindex and out of the sitemap, with no canonical URL to offer.
export const metadata: Metadata = {
  ...buildMetadata({ title, description, path: "/checkout", noindex: true }),
  alternates: undefined,
};

type Params = Pick<PageProps<"/checkout/pay/[orderId]">, "params">;

/**
 * Order ids exist only at request time, so this streams behind the static
 * frame. An unknown id therefore renders the not-found page (with noindex)
 * under a 200: a real 404 would need `proxy.ts` to read the order store
 * (lib/route-guards.ts guards only slugs known at build time).
 */
async function PayOrder({ params }: Params) {
  const { orderId } = await params;
  // Payment status changes: read it for each request, never into a prerender.
  await connection();
  const order = await orderStore.getOrder(orderId);
  if (!order) notFound();
  // Succeeded or waiting to be confirmed: there is nothing left to pay.
  if (isClosedToPayment(order)) redirect(order.confirmationPath);
  return <PaymentView key={order.id} order={withoutCustomer(order)} />;
}

export default function PayPage({ params }: PageProps<"/checkout/pay/[orderId]">) {
  return (
    <>
      <header className="border-b border-line bg-surface-alt">
        <Container className="py-8 sm:py-12">
          <Breadcrumbs
            items={[{ label: "Home", href: "/" }, { label: "Demo cart", href: "/cart" }, { label: title }]}
          />
          <p className="type-label mt-6">Test mode</p>
          <h1 className="type-h1 mt-2 text-navy">{title}</h1>
          <p className="type-body mt-3 max-w-2xl text-subtle">
            This is a test checkout. There is no real payment: nothing is charged or delivered, and no real card is
            ever needed.
          </p>
        </Container>
      </header>

      <Container className="py-10 sm:py-14">
        <Suspense fallback={<p className="type-body text-subtle">Loading your demo order&hellip;</p>}>
          <PayOrder params={params} />
        </Suspense>
      </Container>
    </>
  );
}
