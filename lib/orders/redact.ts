/**
 * What of an order the payment step may send to the browser. It shows the
 * amount, method and status, never who ordered, so the pay page's props and
 * `payOrderAction`'s result leave the customer's details on the server.
 * The confirmation page does show them, reading the store itself: there the
 * order id, a random UUID, acts as the link's secret.
 */
import type { Order } from "@/lib/orders/types";

/** The same order with every customer detail blanked. */
export function withoutCustomer(order: Order): Order {
  return {
    ...order,
    customer: {
      name: "",
      email: "",
      phone: "",
      billingAddress: { line1: "", city: "", state: "", postalCode: "", country: "" },
    },
  };
}
