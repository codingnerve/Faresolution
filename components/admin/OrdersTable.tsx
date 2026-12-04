"use client";

import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";
import Link from "next/link";
import { useId } from "react";
import { FULFILLMENT_LABELS, METHOD_LABELS, PaymentStatusBadge } from "@/components/orders/status";
import { buttonClasses } from "@/components/ui/Button";
import { formatCents, formatTimestamp } from "@/lib/orders/format";
import type { Order } from "@/lib/orders/types";
import { cn } from "@/lib/utils";

/** A short value let onto two lines, leaving width for the other columns: the rows are that high already. */
const stacked = (value: string) => <span className="block w-max max-w-24 whitespace-normal">{value}</span>;

// Module scope: the table needs the same features and columns on every render.
const features = tableFeatures({});
const column = createColumnHelper<typeof features, Order>();

const columns = column.columns([
  column.accessor("orderReference", { header: "Order reference" }),
  column.display({
    id: "customer",
    header: "Customer",
    cell: ({ row }) => (
      <span className="block w-max max-w-48 wrap-anywhere">
        <span className="block font-medium">{row.original.customer.name}</span>
        <span className="block text-subtle">{row.original.customer.email}</span>
      </span>
    ),
  }),
  column.accessor("createdAt", { header: "Date", cell: ({ getValue }) => stacked(formatTimestamp(getValue())) }),
  column.accessor("paymentMethod", { header: "Method", cell: ({ getValue }) => stacked(METHOD_LABELS[getValue()]) }),
  column.accessor("paymentStatus", {
    header: "Payment status",
    cell: ({ getValue }) => <PaymentStatusBadge status={getValue()} />,
  }),
  column.display({
    id: "transaction",
    header: "Transaction ID",
    // The latest attempt's. It wraps rather than widening the table further.
    cell: ({ row }) => (
      <span className="block w-max max-w-28 font-mono text-xs wrap-anywhere whitespace-normal">
        {row.original.paymentAttempts.at(-1)?.transactionRef ?? "None yet"}
      </span>
    ),
  }),
  column.accessor("totalCents", { header: "Demo total", cell: ({ getValue }) => formatCents(getValue()) }),
  column.accessor("fulfillmentStatus", {
    header: "Fulfillment",
    cell: ({ getValue }) => stacked(FULFILLMENT_LABELS[getValue()]),
  }),
  column.display({
    id: "details",
    header: "Details",
    cell: ({ row }) => (
      <Link href={`/admin/orders/${row.original.id}`} className={buttonClasses({ variant: "link" })}>
        View<span className="sr-only"> demo order {row.original.orderReference}</span>
      </Link>
    ),
  }),
]);

// Tight, so that as many of the columns as possible show without scrolling.
const cellClasses = "border-b border-line px-2 py-3 align-top";

/**
 * The demo orders as the server filtered and ordered them. On a narrow screen
 * the table scrolls inside its own region, which takes keyboard focus so that it
 * can be scrolled without a pointer; the page itself never scrolls sideways.
 */
export function OrdersTable({ orders }: { orders: Order[] }) {
  const captionId = useId();
  const table = useTable({ features, columns, data: orders, getRowId: (order) => order.id });
  return (
    <div
      role="region"
      aria-labelledby={captionId}
      tabIndex={0}
      // Relative, so that the screen-reader text inside is clipped with the table.
      className="relative overflow-x-auto rounded-lg border border-line"
    >
      <table className="w-full border-collapse text-left text-sm text-ink">
        <caption id={captionId} className="px-2.5 py-2 text-left text-sm font-semibold text-navy">
          Demo test orders
        </caption>
        <thead className="bg-surface-alt">
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((header) => (
                <th
                  key={header.id}
                  scope="col"
                  className={cn(
                    "border-y border-line-strong px-2.5 py-2 font-semibold whitespace-nowrap text-navy",
                    header.column.id === "totalCents" && "text-right",
                  )}
                >
                  <table.FlexRender header={header} />
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr key={row.id}>
              {row.getAllCells().map((cell) =>
                cell.column.id === "orderReference" ? (
                  <th key={cell.id} scope="row" className={cn(cellClasses, "font-medium whitespace-nowrap")}>
                    <table.FlexRender cell={cell} />
                  </th>
                ) : (
                  <td
                    key={cell.id}
                    className={cn(
                      cellClasses,
                      "whitespace-nowrap",
                      cell.column.id === "customer" && "whitespace-normal",
                      cell.column.id === "totalCents" && "text-right tabular-nums",
                    )}
                  >
                    <table.FlexRender cell={cell} />
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
