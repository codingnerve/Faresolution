/** Display formatting for the demo checkout's money, which is integer cents everywhere else. */

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** "$10.99" for 1099. */
export function formatCents(cents: number): string {
  return dollars.format(cents / 100);
}
