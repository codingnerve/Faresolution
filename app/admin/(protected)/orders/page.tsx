import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import { OrderFilters } from "@/components/admin/OrderFilters";
import { OrdersTable } from "@/components/admin/OrdersTable";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireAdmin } from "@/lib/admin/require-admin";
import { parseOrderFilters } from "@/lib/orders/filters";
import { orderStore } from "@/lib/orders/store";

// noindex comes from the layout.
export const metadata: Metadata = { title: "Demo orders" };

export default async function AdminOrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  // First, always: the layout's check does not keep this page out of a signed-out response.
  await requireAdmin();
  const { values, filter, ignored } = parseOrderFilters(await searchParams);
  const orders = await orderStore.listOrders(filter);
  const filtered = Object.keys(filter).length > 0;
  return (
    <Container className="py-8 sm:py-12">
      <h1 className="type-h1 text-navy">Demo orders</h1>
      <p className="type-body mt-3 text-subtle">
        Orders saved by the demo checkout, newest first. They are test data: no real payment was made.
      </p>
      <div className="mt-8">
        <OrderFilters values={values} />
      </div>
      {ignored.length > 0 && (
        <p role="status" className="mt-4 text-sm font-medium text-danger">
          Ignored a filter that could not be read: {ignored.join(", ")}.
        </p>
      )}
      <div className="mt-6">
        {orders.length > 0 ? (
          <>
            <p className="type-meta mb-3">
              {`${orders.length} demo ${orders.length === 1 ? "order" : "orders"}${filtered ? " matching these filters" : ""}`}
            </p>
            <OrdersTable orders={orders} />
          </>
        ) : filtered ? (
          <EmptyState
            headingLevel={2}
            icon={SearchX}
            title="No demo orders match these filters"
            description="Try another search, payment status or date range."
            action={
              <Button variant="secondary" href="/admin/orders">
                Show all demo orders
              </Button>
            }
          />
        ) : (
          <EmptyState
            headingLevel={2}
            title="No demo orders yet"
            description="Test orders appear here once someone completes the demo checkout."
          />
        )}
      </div>
    </Container>
  );
}
