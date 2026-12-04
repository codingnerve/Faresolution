import type { Metadata } from "next";
import { StatTile } from "@/components/admin/StatTile";
import { Container } from "@/components/ui/Container";
import { requireAdmin } from "@/lib/admin/require-admin";
import { formatCents } from "@/lib/orders/format";
import { orderStore } from "@/lib/orders/store";

// noindex comes from the layout.
export const metadata: Metadata = { title: "Demo order dashboard" };

const count = new Intl.NumberFormat("en-US");

export default async function AdminDashboardPage() {
  // First, always: the layout's check does not keep this page out of a signed-out response.
  await requireAdmin();
  const stats = await orderStore.getOrderStats();
  return (
    <Container className="py-8 sm:py-12">
      <h1 className="type-h1 text-navy">Demo order dashboard</h1>
      <p className="type-body mt-3 text-subtle">
        All orders saved by the demo checkout, counted when this page loaded. They are test data.
      </p>
      <dl className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatTile
          label="Total demo orders"
          value={count.format(stats.totalOrders)}
          hint="Every test order, whatever its payment status."
        />
        <StatTile
          label="Total demo customers"
          value={count.format(stats.totalCustomers)}
          hint="Distinct email addresses across all demo orders, paid or not."
        />
        <StatTile
          label="Successful demo transactions"
          value={count.format(stats.successfulTransactions)}
          tone="success"
          hint="Orders whose demo payment succeeded, one transaction each."
        />
        <StatTile
          label="Failed demo orders"
          value={count.format(stats.failedTransactions)}
          tone="danger"
          hint="Orders whose latest demo payment failed. Repeat failures count once; a successful retry removes the order."
        />
        <StatTile
          label="Pending demo orders"
          value={count.format(stats.pendingOrders)}
          tone="warning"
          hint="No demo payment has been attempted yet."
        />
        <StatTile
          label="Total demo sales value"
          value={formatCents(stats.totalDemoSalesCents)}
          hint="Order totals, after discount and with tax, of successful demo orders. No money was charged."
        />
      </dl>
    </Container>
  );
}
