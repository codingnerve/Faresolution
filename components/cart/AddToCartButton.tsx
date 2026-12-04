"use client";

import { ShoppingCart } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { QuantityStepper } from "@/components/cart/QuantityStepper";
import { Button } from "@/components/ui/Button";
import { MIN_QUANTITY } from "@/lib/cart/quantity";
import { useCart } from "@/lib/cart/useCart";
import { formatCents } from "@/lib/orders/format";
import { cn } from "@/lib/utils";

type AddToCartButtonProps = {
  slug: string;
  name: string;
  /** Set when the cart would charge a sample amount rather than a published price. */
  sampleUnitPriceCents?: number | null;
  className?: string;
};

/**
 * Primary purchase action on a product page: a quantity stepper (default 1)
 * next to an "Add to cart" button that adds the line to the client-side cart
 * (`useCart`) and confirms with a toast, without navigating away. Because it
 * sits beside a real vendor's published price, it always says that the
 * checkout is a demo, and says so too when the cart's amount is only a sample.
 */
export function AddToCartButton({ slug, name, sampleUnitPriceCents = null, className }: AddToCartButtonProps) {
  const { add } = useCart();
  const [quantity, setQuantity] = useState(MIN_QUANTITY);
  const noteId = useId();
  const sampleId = useId();
  const sample = sampleUnitPriceCents !== null;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-stretch gap-2">
        <QuantityStepper value={quantity} onChange={setQuantity} />
        <Button
          type="button"
          variant="primary"
          className="flex-1"
          aria-describedby={sample ? `${noteId} ${sampleId}` : noteId}
          onClick={() => {
            add(slug, quantity);
            toast.success(`Added ${name} to your cart`);
          }}
        >
          <ShoppingCart aria-hidden="true" strokeWidth={1.75} />
          Add to cart
        </Button>
      </div>
      <p id={noteId} className="type-meta text-center">
        Demo checkout: no real purchase or payment
      </p>
      {sample && (
        <p id={sampleId} className="type-meta text-center font-medium text-amber-ink">
          {`Sample price in the test cart: ${formatCents(sampleUnitPriceCents)} each, not a published price`}
        </p>
      )}
    </div>
  );
}
