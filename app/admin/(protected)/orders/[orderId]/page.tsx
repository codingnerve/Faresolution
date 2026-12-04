import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { useId, type ReactNode } from "react";
import { FulfillmentControl } from "@/components/admin/FulfillmentControl";
import { PaymentResolutionControl } from "@/components/admin/PaymentResolutionControl";
import { ConfirmationDocument } from "@/components/orders/ConfirmationDocument";
import { METHOD_LABELS } from "@/components/orders/status";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { requireAdmin } from "@/lib/admin/require-admin";
import { formatTimestamp } from "@/lib/orders/format";
import { withSamplePriceMarks } from "@/lib/orders/sample-prices";
import { orderStore } from "@/lib/orders/store";
import type { Order, PaymentOutcome } from "@/lib/orders/types";

// Fixed words: a title built from the order would need its own check. noindex comes from the layout.
export const metadata: Metadata = { title: "Demo order record" };

const OUTCOMES: Record<PaymentOutcome, string> = { success: "Demo success", failure: "Demo failure", pending: "Demo pending" };

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="type-label">{label}</dt>
      <dd className="mt-1 text-sm wrap-anywhere text-ink">{value}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="type-h3 text-navy">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** What the printable record leaves out, kept for support and debugging. */
function SupportDetails({ order }: { order: Order }) {
  return (
    <div className="space-y-8 border-t border-line pt-8">
      <Section title="Contact and dates (demo)">
        <dl className="mt-3 grid gap-4 sm:grid-cols-3">
          <Detail label="Phone" value={order.customer.phone} />
          <Detail label="Ordered" value={formatTimestamp(order.createdAt)} />
          <Detail label="Last updated" value={formatTimestamp(order.updatedAt)} />
        </dl>
      </Section>
      <Section title="Demo payment attempts">
        {order.paymentAttempts.length === 0 ? (
          <p className="type-body mt-3 text-subtle">No demo payment has been attempted.</p>
        ) : (
          <ol className="mt-3 space-y-3">
            {order.paymentAttempts.map((attempt) => (
              <li key={attempt.id} className="rounded-md border border-line p-4">
                <dl className="grid gap-4 sm:grid-cols-2">
                  <Detail label="Method" value={METHOD_LABELS[attempt.method]} />
                  <Detail label="Outcome" value={OUTCOMES[attempt.outcome]} />
                  <Detail label="Demo transaction reference" value={attempt.transactionRef} />
                  <Detail label="Processed" value={formatTimestamp(attempt.processedAt)} />
                </dl>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </div>
  );
}

export default async function AdminOrderPage({ params }: PageProps<"/admin/orders/[orderId]">) {
  // First, always: before the id is read, so a signed-out request learns nothing about it.
  await requireAdmin();
  const { orderId } = await params;
  const order = await orderStore.getOrder(orderId);
  if (!order) notFound();
  return (
    // Printing keeps only this page (see the `data-demo-record-page` rule in
    // globals.css), so this stays the outermost element, a direct child of <main>.
    // Inside it, everything marked admin-only is left off the printout.
    <div data-demo-record-page="">
      <Container width="narrow" className="space-y-8 py-8 sm:py-12 print:max-w-none print:p-0">
        <div data-admin-only="" className="space-y-6 print:hidden">
          <div>
            <Button variant="link" href="/admin/orders">
              All demo orders
            </Button>
            <h1 className="type-h1 mt-3 wrap-anywhere text-navy">Demo order {order.orderReference}</h1>
          </div>
          <PaymentResolutionControl orderId={order.id} paymentStatus={order.paymentStatus} />
          <FulfillmentControl orderId={order.id} current={order.fulfillmentStatus} paymentStatus={order.paymentStatus} />
        </div>
        <ConfirmationDocument order={await withSamplePriceMarks(order)} variant="admin" />
        <div data-admin-only="" className="print:hidden">
          <SupportDetails order={order} />
        </div>
      </Container>
    </div>
  );
}
