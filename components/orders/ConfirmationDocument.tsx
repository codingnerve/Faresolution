import { useId, type ReactNode } from "react";
import { PrintButton } from "@/components/orders/PrintButton";
import { METHOD_LABELS, PaymentStatusBadge, SamplePriceTag } from "@/components/orders/status";
import { formatCents } from "@/lib/orders/format";
import { DEMO_TAX_RATE } from "@/lib/orders/pricing";
import type { Order } from "@/lib/orders/types";
import { cn } from "@/lib/utils";

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="type-label">{label}</dt>
      <dd className="mt-1 text-sm wrap-anywhere text-ink">{children}</dd>
    </div>
  );
}

function Total({ label, amount, total = false }: { label: string; amount: string; total?: boolean }) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-4",
        total ? "border-t border-line-strong pt-2 text-base font-semibold text-navy" : "text-sm text-ink",
      )}
    >
      <dt className="min-w-0 wrap-anywhere">{label}</dt>
      <dd className="text-right tabular-nums">{amount}</dd>
    </div>
  );
}

const cell = "border-b border-line py-2 pl-2 text-right align-top whitespace-nowrap tabular-nums sm:pl-4";
const columnHead = "border-b border-line-strong py-2 align-bottom font-semibold text-navy";

type ConfirmationDocumentProps = {
  order: Order;
  /** The customer gets a Print control and is spoken to; the admin gets neither. */
  variant: "customer" | "admin";
};

/** What the record says about "delivery" of a paid order. A delivered one is never said to be still to come. */
function deliveryNote(order: Order, variant: ConfirmationDocumentProps["variant"]): string {
  const delivered = order.fulfillmentStatus === "delivered";
  if (variant === "admin") return `Demo delivery: ${delivered ? "marked" : "not yet marked"} delivered.`;
  return delivered
    ? 'Your order has been marked as "delivered".'
    : 'Delivery is simulated: your order will be shown as "delivered" within 24 hours.';
}

/**
 * The printable record of one demo order, customer details included. It is
 * deliberately not an invoice or receipt, and says it is a test at the top, on
 * every printed page of a long order and at the end. Borders and text carry
 * that warning, so it survives printing without background graphics.
 */
export function ConfirmationDocument({ order, variant }: ConfirmationDocumentProps) {
  const headingId = useId();
  const attempt = order.paymentAttempts.at(-1);
  const { name, email, billingAddress } = order.customer;
  const { line1, line2, city, state, postalCode, country } = billingAddress;

  return (
    <article aria-labelledby={headingId} className="min-w-0 space-y-8 text-ink">
      <div
        data-demo-banner=""
        className="break-inside-avoid rounded-lg border-4 border-dashed border-amber-ink bg-amber-tint p-4 text-center sm:p-5"
      >
        <p className="text-lg leading-snug font-bold text-balance text-amber-ink uppercase sm:text-xl">
          Test transaction &mdash; demo payment, not a real charge
        </p>
        <p className="mt-2 text-sm font-medium text-ink">
          No real money moves and no software is sent. This is not an invoice or a tax receipt.
        </p>
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 id={headingId} className="type-h2 text-navy">
            Order record
          </h2>
          {variant === "customer" && <PrintButton />}
        </div>
        <p className="mt-3">
          <PaymentStatusBadge status={order.paymentStatus} className="h-auto min-h-6 py-1 text-sm whitespace-normal" />
        </p>
        {order.paymentStatus === "demo_pending" && (
          <div className="mt-4 break-inside-avoid rounded-md border border-line-strong bg-surface-alt p-4 text-sm">
            <p className="font-semibold text-navy">Payment pending confirmation</p>
            <p className="mt-1">
              This test payment has been submitted and is not yet confirmed. Nothing has been charged.
              {variant === "customer" && <span className="print:hidden"> Reload this page later to see the result.</span>}
            </p>
          </div>
        )}
        <dl className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 print:grid-cols-2">
          <Detail label="Order reference">{order.orderReference}</Detail>
          <Detail label="Demo transaction reference">{attempt?.transactionRef ?? "None yet"}</Detail>
          <Detail label="Payment method">{METHOD_LABELS[order.paymentMethod]}</Detail>
          <Detail label="Customer">
            <span className="block">{name}</span>
            <span className="block">{email}</span>
          </Detail>
          <Detail label="Billing address">
            <span className="block">{line1}</span>
            {line2 && <span className="block">{line2}</span>}
            <span className="block">{`${city}, ${state} ${postalCode}`}</span>
            <span className="block">{country}</span>
          </Detail>
        </dl>
      </div>

      {/* Scrolls inside itself if amounts ever outgrow a narrow screen, never the page. */}
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full border-collapse text-left text-xs sm:text-sm">
          <caption className="type-h3 mb-2 text-left text-navy">Items</caption>
          {/* Unbreakable, so browsers repeat it, and the warning in it, on each printed page. */}
          <thead className="break-inside-avoid">
            <tr className="hidden print:table-row">
              <td colSpan={4} className="border border-dashed border-amber-ink p-1 text-center font-bold uppercase">
                Test / demo transaction &mdash; not a real charge
              </td>
            </tr>
            <tr>
              <th scope="col" className={columnHead}>
                Item
              </th>
              <th scope="col" className={cn(columnHead, "pl-2 text-right sm:pl-4")}>
                <abbr title="Quantity" className="no-underline">
                  Qty
                </abbr>
              </th>
              <th scope="col" className={cn(columnHead, "pl-2 text-right sm:pl-4")}>
                Unit price
              </th>
              <th scope="col" className={cn(columnHead, "pl-2 text-right sm:pl-4")}>
                Line total
              </th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((item) => (
              <tr key={item.productSlug} className="break-inside-avoid">
                <th scope="row" className="border-b border-line py-2 align-top font-medium wrap-anywhere text-ink">
                  {item.productName}
                  {item.samplePrice && (
                    <>
                      {" "}
                      <SamplePriceTag className="mt-1" />
                    </>
                  )}
                </th>
                <td className={cell}>{item.quantity}</td>
                <td className={cell}>{formatCents(item.unitPriceCents)}</td>
                <td className={cell}>{formatCents(item.unitPriceCents * item.quantity)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Kept on one printed page, so a page without table rows still ends with the warning. */}
      <div className="break-inside-avoid space-y-6">
        <dl className="ml-auto max-w-xs space-y-2">
          <Total label="Subtotal" amount={formatCents(order.subtotalCents)} />
          {(order.couponCode || order.discountCents > 0) && (
            <Total
              label={order.couponCode ? `Discount (${order.couponCode})` : "Discount"}
              amount={`−${formatCents(order.discountCents)}`}
            />
          )}
          <Total label={`Tax (${Math.round(DEMO_TAX_RATE * 100)}%)`} amount={formatCents(order.taxCents)} />
          <Total label="Total (not charged)" amount={formatCents(order.totalCents)} total />
        </dl>

        {order.paymentStatus === "demo_success" && (
          <div className="rounded-md border border-line-strong bg-surface-alt p-4 text-sm">
            <p>{deliveryNote(order, variant)}</p>
            <p className="mt-2 font-semibold text-navy">
              No software is actually sent: this is a test environment.
            </p>
          </div>
        )}

        <p className="border-t border-dashed border-line-strong pt-3 text-center text-xs font-semibold text-ink">
          End of demo record. Test transaction, not a real charge.
        </p>
      </div>
    </article>
  );
}
