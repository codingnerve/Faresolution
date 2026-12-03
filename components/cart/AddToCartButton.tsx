"use client";

import { Minus, Plus, ShoppingCart } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { useCart } from "@/lib/cart/useCart";
import { cn } from "@/lib/utils";

const MIN_QUANTITY = 1;
const MAX_QUANTITY = 20;

type AddToCartButtonProps = {
  slug: string;
  name: string;
  className?: string;
};

function clampQuantity(value: number): number {
  if (!Number.isFinite(value)) return MIN_QUANTITY;
  return Math.min(MAX_QUANTITY, Math.max(MIN_QUANTITY, Math.round(value)));
}

/**
 * Primary purchase action on a product page: a quantity stepper (default 1,
 * clamped to 1-20) next to an "Add to cart" button that adds the line to the
 * client-side cart (`useCart`) and confirms with a toast, without navigating
 * away.
 */
export function AddToCartButton({ slug, name, className }: AddToCartButtonProps) {
  const { add } = useCart();
  const [quantity, setQuantity] = useState(MIN_QUANTITY);
  const quantityId = useId();

  return (
    <div className={cn("flex items-stretch gap-2", className)}>
      <div className="flex h-10 shrink-0 items-center rounded-md border border-line-strong bg-surface">
        <button
          type="button"
          aria-label="Decrease quantity"
          disabled={quantity <= MIN_QUANTITY}
          onClick={() => setQuantity((q) => clampQuantity(q - 1))}
          className="flex h-full w-8 items-center justify-center text-ink transition-colors hover:bg-surface-alt disabled:pointer-events-none disabled:opacity-50"
        >
          <Minus aria-hidden="true" className="size-3.5" strokeWidth={2} />
        </button>
        <label htmlFor={quantityId} className="sr-only">
          Quantity
        </label>
        <input
          id={quantityId}
          type="number"
          inputMode="numeric"
          min={MIN_QUANTITY}
          max={MAX_QUANTITY}
          value={quantity}
          onChange={(event) => setQuantity(clampQuantity(event.target.valueAsNumber))}
          className="h-full w-10 border-x border-line-strong bg-surface text-center text-sm tabular-nums text-ink [appearance:textfield] focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <button
          type="button"
          aria-label="Increase quantity"
          disabled={quantity >= MAX_QUANTITY}
          onClick={() => setQuantity((q) => clampQuantity(q + 1))}
          className="flex h-full w-8 items-center justify-center text-ink transition-colors hover:bg-surface-alt disabled:pointer-events-none disabled:opacity-50"
        >
          <Plus aria-hidden="true" className="size-3.5" strokeWidth={2} />
        </button>
      </div>
      <Button
        type="button"
        variant="primary"
        className="flex-1"
        onClick={() => {
          add(slug, quantity);
          toast.success(`Added ${name} to your cart`);
        }}
      >
        <ShoppingCart aria-hidden="true" strokeWidth={1.75} />
        Add to cart
      </Button>
    </div>
  );
}
