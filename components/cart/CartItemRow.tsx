import { X } from "lucide-react";
import Link from "next/link";
import { QuantityStepper } from "@/components/cart/QuantityStepper";
import { productHref } from "@/components/layout/navigation";
import { SamplePriceTag } from "@/components/orders/status";
import { ProductLogo } from "@/components/ui/ProductLogo";
import type { CartLine } from "@/lib/cart/useCart";
import { formatCents } from "@/lib/orders/format";

type CartItemRowProps = {
  line: CartLine;
  onQuantityChange: (slug: string, quantity: number) => void;
  onRemove: (slug: string) => void;
};

/** One cart line: product, unit price (marked when it is a sample), quantity, line total and remove. */
export function CartItemRow({ line, onQuantityChange, onRemove }: CartItemRowProps) {
  return (
    <div className="rounded-lg border border-line bg-surface p-4 shadow-card sm:p-5">
      <div className="flex items-start gap-3">
        <ProductLogo name={line.name} color={line.brandColor} logo={line.logo} size={40} />
        <div className="min-w-0 flex-1">
          <h3 className="text-[0.9375rem] font-semibold break-words text-navy">
            <Link href={productHref(line.slug)} className="rounded-xs hover:text-blue-ink">
              {line.name}
            </Link>
          </h3>
          <p className="type-meta flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
            <span>{formatCents(line.unitPriceCents)} each</span>
            {line.samplePrice && <SamplePriceTag />}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onRemove(line.slug)}
          aria-label={`Remove ${line.name} from cart`}
          title={`Remove ${line.name}`}
          className="grid size-8 shrink-0 place-items-center rounded-md text-subtle hover:bg-surface-alt hover:text-navy"
        >
          <X aria-hidden="true" className="size-4" strokeWidth={2} />
        </button>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        {/* The stepper's own labels do not say which product, so the group does. */}
        <div role="group" aria-label={`Quantity of ${line.name}`}>
          <QuantityStepper value={line.quantity} onChange={(quantity) => onQuantityChange(line.slug, quantity)} />
        </div>
        <p className="ml-auto text-base font-semibold text-navy tabular-nums">
          <span className="sr-only">Line total </span>
          {formatCents(line.lineTotalCents)}
        </p>
      </div>
    </div>
  );
}
