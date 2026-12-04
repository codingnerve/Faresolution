"use client";

import { ShoppingCart } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { CartSummary } from "@/components/cart/CartSummary";
import { CheckoutForm } from "@/components/checkout/CheckoutForm";
import { FormAlert, fixFieldsTitle } from "@/components/forms/fields";
import { SamplePriceTag } from "@/components/orders/status";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { useCart, type CartLine } from "@/lib/cart/useCart";
import { useCouponCode } from "@/lib/cart/useCouponCode";
import { useMounted } from "@/lib/hooks/useMounted";
import { createOrderAction } from "@/lib/orders/actions";
import { formatCents } from "@/lib/orders/format";
import { findOrderLinesProblem, ORDER_LINES_MESSAGES } from "@/lib/orders/limits";
import type { PaymentMethod } from "@/lib/orders/types";
import type { CheckoutValues } from "@/lib/validation";

const UNREACHABLE = "We couldn't reach the demo checkout. Check your connection and try again.";

/** What is being ordered, read only: quantities are changed on the cart page. */
function OrderLines({ lines }: { lines: CartLine[] }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="rounded-lg border border-line bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={headingId} className="type-h3 text-navy">
          In this order
        </h2>
        <Link href="/cart" className="rounded-xs text-sm text-blue-ink underline underline-offset-2 hover:text-navy">
          Edit cart
        </Link>
      </div>
      <ul className="mt-3 divide-y divide-line">
        {lines.map((line) => (
          <li key={line.slug} className="flex items-start justify-between gap-4 py-3 text-sm last:pb-0">
            <span className="min-w-0">
              <span className="block font-medium break-words text-navy">{line.name}</span>
              <span className="type-meta block tabular-nums">
                {line.quantity} &times; {formatCents(line.unitPriceCents)}
              </span>
              {line.samplePrice && <SamplePriceTag className="mt-1" />}
            </span>
            <span className="text-ink tabular-nums">{formatCents(line.lineTotalCents)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The checkout for the cart kept in this browser. Sends only slugs, quantities,
 * the applied code and the customer's details; the server prices the order.
 */
export function CheckoutView() {
  const mounted = useMounted();
  const router = useRouter();
  const { lines, totals, clear } = useCart();
  const coupon = useCouponCode();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  /** Where a just-created order continues; set until the browser gets there. */
  const [nextPath, setNextPath] = useState<string | null>(null);
  const inFlight = useRef(false);
  const visible = useRef(true);
  const errorRef = useRef<HTMLDivElement>(null);

  // Cache Components hides this page on navigation instead of unmounting it, so
  // a return visit must not still be showing the last order's redirect or error.
  useLayoutEffect(() => {
    visible.current = true;
    return () => {
      visible.current = false;
      setNextPath(null);
      setError(null);
    };
  }, []);

  // The banner sits above a long form: bring it to whoever pressed the button below.
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  const placeOrder = (customer: CheckoutValues, paymentMethod: PaymentMethod) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    const items = lines.map((line) => ({ slug: line.slug, quantity: line.quantity }));
    startTransition(async () => {
      try {
        const result = await createOrderAction({ items, couponCode: coupon.appliedCode, customer, paymentMethod });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        const path = `/checkout/pay/${result.orderId}`;
        // Committed before the cart empties, so "your cart is empty" never flashes.
        if (visible.current) flushSync(() => setNextPath(path));
        clear();
        coupon.clear();
        router.push(path);
      } catch {
        setError(UNREACHABLE);
      } finally {
        inFlight.current = false;
      }
    });
  };

  if (!mounted) return <p className="type-body text-subtle">Checking this browser&rsquo;s cart&hellip;</p>;

  if (nextPath) {
    return (
      <p role="status" className="type-body text-ink">
        Test order created.{" "}
        <Link href={nextPath} className="rounded-xs text-blue-ink underline underline-offset-2 hover:text-navy">
          Continue to the test payment step
        </Link>
        .
      </p>
    );
  }

  const problem = findOrderLinesProblem(lines);
  if (problem) {
    return (
      <EmptyState
        headingLevel={2}
        icon={ShoppingCart}
        title={problem === "empty" ? "Your cart is empty" : "Your cart needs a change"}
        description={ORDER_LINES_MESSAGES[problem]}
        action={<Button href="/cart">Go to your cart</Button>}
      />
    );
  }

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <div className="min-w-0">
        <div ref={errorRef} tabIndex={-1} className={error ? "mb-6 rounded-lg" : undefined}>
          <FormAlert
            showSummary={false}
            items={[]}
            summaryTitle={(count) => fixFieldsTitle(count, "continuing")}
            retryMessage={error}
            fieldHref={(name) => `#${name}`}
            onJump={() => {}}
          />
        </div>
        <CheckoutForm onSubmit={placeOrder} pending={pending} />
      </div>

      <div className="min-w-0 space-y-4">
        <OrderLines lines={lines} />
        <CartSummary
          totals={totals(coupon.appliedCode)}
          couponCode={coupon.draft}
          onCouponCodeChange={coupon.setDraft}
          onApplyCoupon={coupon.apply}
          couponError={coupon.error}
        />
      </div>
    </div>
  );
}
