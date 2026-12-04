/**
 * What of an order may go to the browser. The payment step shows the amount,
 * method and status, never who ordered, so the customer's details stay on the
 * server: an order id alone must not be enough to read them back.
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
