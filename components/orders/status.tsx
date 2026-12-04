/** How a demo order's method and statuses are worded, on the customer's record and in the admin. */
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import type { FulfillmentStatus, PaymentMethod, PaymentStatus } from "@/lib/orders/types";
import { cn } from "@/lib/utils";

export const METHOD_LABELS: Record<PaymentMethod, string> = { paypal: "PayPal (demo)", razorpay: "Razorpay (demo)" };

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  pending: "Demo payment pending",
  demo_success: "Demo payment successful",
  demo_failed: "Demo payment failed",
};

export const FULFILLMENT_LABELS: Record<FulfillmentStatus, string> = {
  awaiting_payment: "Awaiting payment",
  processing: "Processing",
  delivered: "Delivered (demo)",
};

const STATUS_STYLES: Record<PaymentStatus, { tone: BadgeTone; className?: string }> = {
  pending: { tone: "neutral" },
  demo_success: { tone: "success" },
  demo_failed: { tone: "neutral", className: "border-danger/30 bg-danger-tint text-danger" },
};

export function PaymentStatusBadge({ status, className }: { status: PaymentStatus; className?: string }) {
  const style = STATUS_STYLES[status];
  return (
    <Badge tone={style.tone} className={cn(style.className, className)}>
      {PAYMENT_STATUS_LABELS[status]}
    </Badge>
  );
}
