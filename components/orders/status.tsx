/** How a demo order's method and statuses are worded, on the customer's record and in the admin. */
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import type { FulfillmentStatus, PaymentMethod, PaymentStatus } from "@/lib/orders/types";
import { cn } from "@/lib/utils";

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  card: "Test card",
  paypal: "PayPal",
  razorpay: "Razorpay",
};

/** In the order the admin's status filter offers them. */
export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  demo_success: "Demo payment successful",
  demo_failed: "Demo payment failed",
  demo_pending: "Demo payment pending",
  pending: "Awaiting payment",
};

export const FULFILLMENT_LABELS: Record<FulfillmentStatus, string> = {
  awaiting_payment: "Awaiting payment",
  processing: "Processing",
  delivered: "Delivered",
};

const STATUS_STYLES: Record<PaymentStatus, { tone: BadgeTone; className?: string }> = {
  pending: { tone: "neutral" },
  demo_pending: { tone: "neutral", className: "border-amber-ink/30 bg-amber-tint text-amber-ink" },
  demo_success: { tone: "success" },
  demo_failed: { tone: "neutral", className: "border-danger/30 bg-danger-tint text-danger" },
};

/** Marks an amount that is not the vendor's published price. */
export function SamplePriceTag({ className }: { className?: string }) {
  return <Badge className={cn("border-amber-ink/30 bg-amber-tint text-amber-ink", className)}>Sample price</Badge>;
}

export function PaymentStatusBadge({ status, className }: { status: PaymentStatus; className?: string }) {
  const style = STATUS_STYLES[status];
  return (
    <Badge tone={style.tone} className={cn(style.className, className)}>
      {PAYMENT_STATUS_LABELS[status]}
    </Badge>
  );
}
