"use client";

import { ShoppingCart } from "lucide-react";
import Link from "next/link";
import { useCart } from "@/lib/cart/useCart";
import { cn } from "@/lib/utils";

/**
 * Header icon link to the cart, styled like the "Saved items" bookmark link
 * next to it, with a small badge showing the item count once the cart is
 * non-empty (capped at "9+").
 */
export function CartLink({ className }: { className?: string }) {
  const { itemCount } = useCart();
  const badge = itemCount > 9 ? "9+" : String(itemCount);
  const label = itemCount > 0 ? `Cart, ${itemCount} item${itemCount === 1 ? "" : "s"}` : "Cart";

  return (
    <Link
      href="/cart"
      aria-label={label}
      title="Cart"
      className={cn(
        "relative inline-flex size-10 items-center justify-center rounded-md text-ink transition-colors hover:bg-surface-alt",
        className,
      )}
    >
      <ShoppingCart aria-hidden="true" className="size-5" strokeWidth={1.75} />
      {itemCount > 0 && (
        <span
          aria-hidden="true"
          className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-navy px-1 text-[0.625rem] font-semibold text-white tabular-nums"
        >
          {badge}
        </span>
      )}
    </Link>
  );
}
