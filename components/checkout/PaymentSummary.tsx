import { useId } from "react";
import { SamplePriceTag } from "@/components/orders/status";
import { formatCents } from "@/lib/orders/format";
import { DEMO_TAX_RATE } from "@/lib/orders/pricing";
import type { Order } from "@/lib/orders/types";
import { cn } from "@/lib/utils";

function Row({ label, amount, total = false }: { label: string; amount: string; total?: boolean }) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-4",
        total ? "border-t border-line pt-3 text-base font-semibold text-navy" : "text-sm text-ink",
      )}
    >
      <dt className="min-w-0 wrap-anywhere">{label}</dt>
      <dd className="text-right tabular-nums">{amount}</dd>
    </div>
  );
}

/**
 * What is being paid for: items, discount, tax and total, from the order the
 * pay page received (which carries no customer details).
 */
export function PaymentSummary({ order, className }: { order: Order; className?: string }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={cn("rounded-lg border border-line bg-surface-alt p-5 sm:p-6", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={headingId} className="type-h3 text-navy">
          Order summary
        </h2>
        <p className="type-meta wrap-anywhere">{order.orderReference}</p>
      </div>

      <ul className="mt-4 divide-y divide-line border-y border-line">
        {order.items.map((item) => (
          <li key={item.productSlug} className="flex items-start justify-between gap-4 py-3 text-sm">
            <span className="min-w-0">
              <span className="block font-medium wrap-anywhere text-navy">{item.productName}</span>
              <span className="type-meta block tabular-nums">
                {item.quantity} &times; {formatCents(item.unitPriceCents)}
              </span>
              {item.samplePrice && <SamplePriceTag className="mt-1" />}
            </span>
            <span className="text-ink tabular-nums">{formatCents(item.unitPriceCents * item.quantity)}</span>
          </li>
        ))}
      </ul>

      <dl className="mt-4 space-y-2.5">
        <Row label="Subtotal" amount={formatCents(order.subtotalCents)} />
        {(order.couponCode || order.discountCents > 0) && (
          <Row
            label={order.couponCode ? `Discount (${order.couponCode})` : "Discount"}
            amount={`−${formatCents(order.discountCents)}`}
          />
        )}
        <Row label={`Tax (${Math.round(DEMO_TAX_RATE * 100)}%)`} amount={formatCents(order.taxCents)} />
        <Row label="Total due" amount={formatCents(order.totalCents)} total />
      </dl>
    </section>
  );
}
