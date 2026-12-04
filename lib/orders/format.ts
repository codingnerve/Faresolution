/** Display formatting for the demo checkout's money, which is integer cents everywhere else. */

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** "$10.99" for 1099. */
export function formatCents(cents: number): string {
  return dollars.format(cents / 100);
}

/**
 * "2026-12-04 13:05 UTC" for a stored ISO timestamp. UTC, because the order
 * list's date filters count UTC days, and the same text on server and browser.
 */
export function formatTimestamp(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}
