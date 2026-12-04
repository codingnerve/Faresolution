/** Quantity rules for the cart's quantity fields. */
import { MAX_ITEM_QUANTITY } from "@/lib/orders/pricing";

export const MIN_QUANTITY = 1;

/** A whole quantity within [MIN_QUANTITY, MAX_ITEM_QUANTITY]; a non-number becomes the minimum. */
export function clampQuantity(value: number): number {
  if (!Number.isFinite(value)) return MIN_QUANTITY;
  return Math.min(MAX_ITEM_QUANTITY, Math.max(MIN_QUANTITY, Math.round(value)));
}

/**
 * The quantity meant by the text in a quantity field while it is being edited,
 * or `null` when there is none yet (empty or not a number).
 */
export function parseQuantityDraft(draft: string): number | null {
  if (draft.trim() === "") return null;
  const value = Number(draft);
  return Number.isFinite(value) ? clampQuantity(value) : null;
}
