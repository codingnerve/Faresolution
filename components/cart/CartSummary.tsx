"use client";

import { useId } from "react";
import { Button } from "@/components/ui/Button";
import { describedBy, inputClass } from "@/components/forms/fields";
import { formatCents } from "@/lib/orders/format";
import { computeOrderTotals, DEMO_COUPON_CODE, DEMO_TAX_RATE } from "@/lib/orders/pricing";
import { cn } from "@/lib/utils";

type CartSummaryProps = {
  totals: ReturnType<typeof computeOrderTotals>;
  /** The text in the code field; `totals` says whether a code is applied. */
  couponCode: string;
  onCouponCodeChange: (value: string) => void;
  onApplyCoupon: () => void;
  couponError: string | null;
};

function Row({ label, amount, total = false }: { label: string; amount: string; total?: boolean }) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-4",
        total ? "border-t border-line pt-3 text-base font-semibold text-navy" : "text-sm text-ink",
      )}
    >
      <dt className="min-w-0">{label}</dt>
      <dd className="text-right tabular-nums">{amount}</dd>
    </div>
  );
}

/**
 * Order totals with the coupon field. It has its own `<form>` (so Enter applies
 * the code): place it beside another form, never inside one.
 */
export function CartSummary({ totals, couponCode, onCouponCodeChange, onApplyCoupon, couponError }: CartSummaryProps) {
  const id = useId();
  const headingId = `${id}-heading`;
  const inputId = `${id}-coupon`;
  const errorId = `${id}-error`;

  return (
    <section aria-labelledby={headingId} className="rounded-lg border border-line bg-surface p-5 shadow-card">
      <h2 id={headingId} className="type-h3 text-navy">
        Order summary
      </h2>
      <dl className="mt-4 space-y-3">
        <Row label="Subtotal" amount={formatCents(totals.subtotalCents)} />
        {totals.couponApplied && (
          <Row label={`Demo discount (${DEMO_COUPON_CODE})`} amount={`−${formatCents(totals.discountCents)}`} />
        )}
        <Row label={`Demo tax (${Math.round(DEMO_TAX_RATE * 100)}%)`} amount={formatCents(totals.taxCents)} />
        <Row label="Total" amount={formatCents(totals.totalCents)} total />
      </dl>

      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onApplyCoupon();
        }}
        className="mt-5"
      >
        <label htmlFor={inputId} className="block text-sm font-medium text-navy">
          Coupon code
        </label>
        <div className="mt-1.5 flex gap-2">
          <input
            id={inputId}
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={couponCode}
            onChange={(event) => onCouponCodeChange(event.target.value)}
            aria-invalid={couponError ? true : undefined}
            aria-describedby={describedBy(couponError && errorId)}
            className={cn(inputClass, "h-10 min-w-0 flex-1")}
          />
          <Button type="submit" variant="secondary">
            Apply
          </Button>
        </div>
        {/* Both regions stay mounted so that what appears in them is announced. */}
        <div role="alert">
          {couponError && (
            <p id={errorId} className="mt-1.5 text-[0.8125rem] text-danger">
              {couponError}
            </p>
          )}
        </div>
        <p role="status" className={totals.couponApplied ? "mt-1.5 text-[0.8125rem] text-success" : "sr-only"}>
          {totals.couponApplied ? `Code ${DEMO_COUPON_CODE} applied.` : ""}
        </p>
      </form>

      <p className="type-meta mt-4">Pricing is simulated for this demo build. No real purchase or payment is made.</p>
    </section>
  );
}
