/** One line in the shopping cart, keyed by product slug. */
export interface CartEntry {
  slug: string;
  quantity: number;
}
