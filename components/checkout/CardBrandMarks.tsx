/**
 * Simple card-brand indicators drawn here: a wordmark and two overlapping
 * circles in the site's own colours. No official logo is downloaded or copied.
 */
import type { CardBrand } from "@/lib/payments/test-cards";
import { cn } from "@/lib/utils";

/** "VISA" set in heavy italics; `className` sets size and colour. */
export function VisaMark({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("font-sans font-extrabold tracking-tight italic leading-none", className)}>
      VISA
    </span>
  );
}

/** Two overlapping circles; `className` sets the height. */
export function MastercardMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 38 24" className={cn("h-5 w-auto shrink-0", className)}>
      <circle cx="12" cy="12" r="11" fill="var(--color-coral)" />
      <circle cx="26" cy="12" r="11" fill="var(--color-amber)" fillOpacity="0.85" />
    </svg>
  );
}

export function BrandMark({ brand, className }: { brand: CardBrand; className?: string }) {
  return brand === "visa" ? <VisaMark className={className} /> : <MastercardMark className={className} />;
}
