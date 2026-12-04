"use client";

import { ArrowRight, ShoppingCart } from "lucide-react";
import { useId, useRef, useState } from "react";
import { CartItemRow } from "@/components/cart/CartItemRow";
import { CartSummary } from "@/components/cart/CartSummary";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { checkCouponCode } from "@/lib/cart/coupon";
import { useCart } from "@/lib/cart/useCart";
import { useMounted } from "@/lib/hooks/useMounted";

/**
 * The visitor's cart, read from this browser's storage. Renders a neutral
 * placeholder on the server and during hydration (storage is never read
 * there), so a cart with items never first claims to be empty. The coupon code
 * only previews the totals here.
 */
export function CartView() {
  const mounted = useMounted();
  const { lines, itemCount, totals, setQuantity, remove } = useCart();
  const [couponInput, setCouponInput] = useState("");
  const [appliedCode, setAppliedCode] = useState<string | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const headingId = useId();

  if (!mounted) return <p className="type-body text-subtle">Checking this browser&rsquo;s cart&hellip;</p>;

  const empty = lines.length === 0;

  const removeLine = (slug: string) => {
    const name = lines.find((line) => line.slug === slug)?.name;
    remove(slug);
    setAnnouncement(`${name} removed from your cart`);
    // The focused button leaves with its row.
    headingRef.current?.focus();
  };

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <section aria-labelledby={headingId}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <h2 id={headingId} ref={headingRef} tabIndex={-1} className="type-h2 text-navy focus:outline-none">
            Cart items
          </h2>
          {!empty && (
            <p className="type-meta tabular-nums">
              {itemCount} {itemCount === 1 ? "item" : "items"}
            </p>
          )}
        </div>
        <span role="status" className="sr-only">
          {announcement}
        </span>

        <div className="mt-6">
          {empty ? (
            <EmptyState
              icon={ShoppingCart}
              title="Your cart is empty"
              description="Use the Add to cart button on any product page to try the demo checkout."
              action={<Button href="/software">Browse software</Button>}
            />
          ) : (
            <ul className="space-y-4">
              {lines.map((line) => (
                <li key={line.slug}>
                  <CartItemRow line={line} onQuantityChange={setQuantity} onRemove={removeLine} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <div className="space-y-4">
        <CartSummary
          totals={totals(appliedCode)}
          couponCode={couponInput}
          onCouponCodeChange={(value) => {
            setCouponInput(value);
            setCouponError(null);
          }}
          onApplyCoupon={() => {
            const result = checkCouponCode(couponInput);
            setAppliedCode(result.appliedCode);
            setCouponError(result.error);
          }}
          couponError={couponError}
        />
        {empty ? (
          <Button size="lg" className="w-full" disabled>
            Proceed to checkout
          </Button>
        ) : (
          <Button href="/checkout" size="lg" className="w-full">
            Proceed to checkout
            <ArrowRight aria-hidden="true" />
          </Button>
        )}
      </div>
    </div>
  );
}
