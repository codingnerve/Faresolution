/**
 * Order domain types for the demo checkout. Plain serialisable data: money is
 * always integer cents, timestamps are ISO 8601 strings.
 */

export interface Address {
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface Customer {
  name: string;
  email: string;
  phone: string;
  billingAddress: Address;
}

export interface OrderItem {
  productSlug: string;
  productName: string;
  unitPriceCents: number;
  quantity: number;
  /** The amount is a sample, not the vendor's published price. Missing on older orders: see `sample-prices.ts`. */
  samplePrice?: boolean;
}

/** "card": the test-card form, which accepts only publicly known test numbers. All three are simulated. */
export type PaymentMethod = "card" | "paypal" | "razorpay";
export type PaymentOutcome = "success" | "failure" | "pending";
/** "pending": no payment submitted yet. "demo_pending": one was submitted and is waiting for the admin to confirm it. */
export type PaymentStatus = "pending" | "demo_pending" | "demo_success" | "demo_failed";
export type FulfillmentStatus = "awaiting_payment" | "processing" | "delivered";
/** What a paid order can be set to: "awaiting_payment" is only ever the payment step's doing. */
export type PaidFulfillmentStatus = Exclude<FulfillmentStatus, "awaiting_payment">;

export interface PaymentAttempt {
  id: string;
  method: PaymentMethod;
  outcome: PaymentOutcome;
  transactionRef: string;
  processedAt: string; // ISO 8601
}

export interface Order {
  id: string;
  orderReference: string;
  customer: Customer;
  items: OrderItem[];
  couponCode: string | null;
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentAttempts: PaymentAttempt[];
  fulfillmentStatus: FulfillmentStatus;
  confirmationPath: string;
  createdAt: string;
  updatedAt: string;
}
