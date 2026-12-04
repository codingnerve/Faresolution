"use client";

import { useId } from "react";
import { Field, inputClass } from "@/components/forms/fields";
import { PAYMENT_STATUS_LABELS } from "@/components/orders/status";
import { Button } from "@/components/ui/Button";
import type { OrderFilterValues } from "@/lib/orders/filters";
import type { PaymentStatus } from "@/lib/orders/types";
import { cn } from "@/lib/utils";

const STATUS_OPTIONS = Object.entries(PAYMENT_STATUS_LABELS) as [PaymentStatus, string][];
const control = cn(inputClass, "h-11 min-w-0");

/**
 * The order list's filters: a plain GET form, so a filtered list is a URL and the
 * server does the filtering. It keeps no state. (A client component only because
 * the shared form primitives are.)
 */
export function OrderFilters({ values }: { values: OrderFilterValues }) {
  const id = useId();
  const field = (name: keyof OrderFilterValues) => ({ id: `${id}-${name}`, name, defaultValue: values[name] });
  return (
    <form
      method="get"
      action="/admin/orders"
      aria-label="Filter demo orders"
      // The inputs are uncontrolled: remount them when a navigation changes the filters.
      key={JSON.stringify(values)}
      className="grid gap-4 rounded-lg border border-line bg-surface-alt p-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      <Field id={`${id}-q`} label="Reference, name, email or transaction ID" errorId={`${id}-q-error`}>
        <input {...field("q")} type="search" maxLength={200} autoComplete="off" className={control} />
      </Field>
      <Field id={`${id}-status`} label="Payment status" errorId={`${id}-status-error`}>
        <select {...field("status")} className={control}>
          <option value="">Any payment status</option>
          {STATUS_OPTIONS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <Field id={`${id}-dateFrom`} label="From date (UTC)" errorId={`${id}-dateFrom-error`}>
        <input {...field("dateFrom")} type="date" className={control} />
      </Field>
      <Field id={`${id}-dateTo`} label="To date (UTC)" errorId={`${id}-dateTo-error`}>
        <input {...field("dateTo")} type="date" className={control} />
      </Field>
      <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-4">
        <Button type="submit">Apply filters</Button>
        <Button variant="link" href="/admin/orders">
          Clear filters
        </Button>
      </div>
    </form>
  );
}
