"use client";

import { Minus, Plus } from "lucide-react";
import { useId, useState } from "react";
import { clampQuantity, MIN_QUANTITY, parseQuantityDraft } from "@/lib/cart/quantity";
import { MAX_ITEM_QUANTITY } from "@/lib/orders/pricing";
import { cn } from "@/lib/utils";

type QuantityStepperProps = {
  value: number;
  /** Always called with a whole quantity from 1 to MAX_ITEM_QUANTITY. */
  onChange: (value: number) => void;
  className?: string;
};

const stepClasses =
  "flex h-full w-8 items-center justify-center text-ink transition-colors hover:bg-surface-alt disabled:pointer-events-none disabled:opacity-50";

/**
 * `-` / number field / `+`. While the field is being edited it shows exactly
 * what was typed, including nothing, so a quantity can be cleared and retyped.
 * Each readable number is reported (clamped) as it is typed; on blur the field
 * snaps to that quantity, or to the minimum if it was left empty.
 */
export function QuantityStepper({ value, onChange, className }: QuantityStepperProps) {
  /** The text being typed; `null` when the field just shows `value`. */
  const [draft, setDraft] = useState<string | null>(null);
  const inputId = useId();

  const step = (delta: number) => {
    setDraft(null);
    onChange(clampQuantity(value + delta));
  };

  return (
    <div className={cn("flex h-10 shrink-0 items-center rounded-md border border-line-strong bg-surface", className)}>
      <button
        type="button"
        aria-label="Decrease quantity"
        disabled={value <= MIN_QUANTITY}
        onClick={() => step(-1)}
        className={stepClasses}
      >
        <Minus aria-hidden="true" className="size-3.5" strokeWidth={2} />
      </button>
      <label htmlFor={inputId} className="sr-only">
        Quantity
      </label>
      <input
        id={inputId}
        type="number"
        inputMode="numeric"
        min={MIN_QUANTITY}
        max={MAX_ITEM_QUANTITY}
        value={draft ?? String(value)}
        onChange={(event) => {
          const text = event.target.value;
          setDraft(text);
          const typed = parseQuantityDraft(text);
          if (typed !== null) onChange(typed);
        }}
        onBlur={() => {
          if (draft === null) return;
          onChange(parseQuantityDraft(draft) ?? MIN_QUANTITY);
          setDraft(null);
        }}
        className="h-full w-10 border-x border-line-strong bg-surface text-center text-sm tabular-nums text-ink [appearance:textfield] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-blue [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <button
        type="button"
        aria-label="Increase quantity"
        disabled={value >= MAX_ITEM_QUANTITY}
        onClick={() => step(1)}
        className={stepClasses}
      >
        <Plus aria-hidden="true" className="size-3.5" strokeWidth={2} />
      </button>
    </div>
  );
}
