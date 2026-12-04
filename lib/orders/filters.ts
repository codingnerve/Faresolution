/**
 * Reads the admin order list's query string into a store filter. The query
 * string is untrusted: a repeated parameter counts once, and a value that cannot
 * be read is dropped and named, so the list never quietly differs from what was
 * asked for.
 */
import type { ListOrdersFilter } from "@/lib/orders/store";
import type { PaymentStatus } from "@/lib/orders/types";

const MAX_QUERY_LENGTH = 200;
const PAYMENT_STATUSES: readonly string[] = [
  "pending",
  "demo_pending",
  "demo_success",
  "demo_failed",
] satisfies PaymentStatus[];

export interface OrderFilterValues {
  q: string;
  status: PaymentStatus | "";
  dateFrom: string;
  dateTo: string;
}

export interface ParsedOrderFilters {
  /** What the filter form shows: only values that are in use. */
  values: OrderFilterValues;
  filter: ListOrdersFilter;
  /** Names of the parameters that could not be read. */
  ignored: string[];
}

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return ((Array.isArray(value) ? value[0] : value) ?? "").trim();
}

const isPaymentStatus = (value: string): value is PaymentStatus => PAYMENT_STATUSES.includes(value);

/** A real calendar day written `YYYY-MM-DD`. */
function isDay(value: string): value is string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  // An impossible day is either invalid or rolls over into another one.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export function parseOrderFilters(params: SearchParams): ParsedOrderFilters {
  const ignored: string[] = [];
  const read = <T extends string>(name: string, label: string, valid: (value: string) => value is T): T | "" => {
    const value = first(params[name]);
    if (!value) return "";
    if (valid(value)) return value;
    ignored.push(label);
    return "";
  };

  const q = first(params.q).slice(0, MAX_QUERY_LENGTH);
  const status = read("status", "payment status", isPaymentStatus);
  const dateFrom = read("dateFrom", "from date", isDay);
  const dateTo = read("dateTo", "to date", isDay);

  const filter: ListOrdersFilter = {
    ...(q && { query: q }),
    ...(status && { paymentStatus: status }),
    ...(dateFrom && { dateFrom }),
    ...(dateTo && { dateTo }),
  };
  return { values: { q, status, dateFrom, dateTo }, filter, ignored };
}
