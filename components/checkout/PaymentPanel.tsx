"use client";

import { Info } from "lucide-react";
import Image from "next/image";
import { useId, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { formatCents } from "@/lib/orders/format";
import type { Order, PaymentMethod, PaymentOutcome } from "@/lib/orders/types";
import { cn } from "@/lib/utils";

/** Looks only: both methods run the same simulation and neither provider is contacted. */
const PROVIDERS: Record<Exclude<PaymentMethod, "card">, { mark: ReactNode; stripe: string; payButton: string }> = {
  paypal: {
    mark: (
      <>
        <Image src="/logos/paypal.svg" alt="" width={256} height={302} unoptimized className="h-8 w-auto" />
        <span className="text-2xl font-bold text-[#003087]">PayPal</span>
      </>
    ),
    stripe: "border-t-[#003087]",
    payButton: "bg-[#0070ba] text-white hover:bg-[#005c99]",
  },
  razorpay: {
    // A plain text wordmark: we hold no official Razorpay asset and do not draw one.
    // Its blue is only 3:1 on white, so it stays on large bold text and fills.
    mark: <span className="text-2xl font-bold text-[#3395ff]">Razorpay</span>,
    stripe: "border-t-[#3395ff]",
    payButton: "bg-[#3395ff] text-navy hover:bg-[#5caaff]",
  },
};

/** Lets a long button label wrap on the narrowest screens. */
const wideButton = "h-auto min-h-12 w-full py-2 text-center whitespace-normal";

type PaymentPanelProps = {
  order: Order;
  /** Proposes a scenario; the server decides and records the outcome. */
  onSimulate: (outcome: PaymentOutcome) => void;
  pending: boolean;
  /** No payment attempts are left: the controls give way to a link that starts again. */
  exhausted?: boolean;
};

/**
 * The demo payment screen for a PayPal or Razorpay order: the amount and three
 * simulation controls. It has no input fields at all, so there is nowhere to
 * type card, bank or password details. A card order uses `CardPaymentForm`.
 */
export function PaymentPanel({ order, onSimulate, pending, exhausted = false }: PaymentPanelProps) {
  const headingId = useId();
  const testingId = useId();
  if (order.paymentMethod === "card") return null;
  const provider = PROVIDERS[order.paymentMethod];
  return (
    <section
      aria-labelledby={headingId}
      className={cn("rounded-lg border border-t-4 border-line bg-surface p-5 shadow-card sm:p-6", provider.stripe)}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2">{provider.mark}</p>
        <p className="type-label">Test payment</p>
      </div>

      <h2 id={headingId} className="mt-6 text-sm font-medium text-subtle">
        Amount due (demo)
      </h2>
      <p className="mt-1 text-3xl font-semibold break-words text-navy tabular-nums">{formatCents(order.totalCents)}</p>
      <p className="type-meta mt-1 break-words">Order {order.orderReference}</p>

      <p className="mt-5 flex items-start gap-3 rounded-md border border-line-strong bg-surface-alt px-4 py-3 text-sm font-medium text-ink">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-blue" strokeWidth={2} />
        <span>This is a DEMO payment screen. No real payment is processed and no card or bank details are collected.</span>
      </p>

      {exhausted ? (
        <Button href="/cart" size="lg" className={cn(wideButton, "mt-5")}>
          Start a new order
        </Button>
      ) : (
        <>
          <Button
            size="lg"
            disabled={pending}
            onClick={() => onSimulate("success")}
            className={cn(wideButton, "mt-5", provider.payButton)}
          >
            Simulate successful payment
          </Button>

          <div role="group" aria-labelledby={testingId} className="mt-6 border-t border-dashed border-line-strong pt-4">
            <p id={testingId} className="type-label">
              Developer testing controls
            </p>
            <Button
              variant="secondary"
              size="lg"
              disabled={pending}
              onClick={() => onSimulate("failure")}
              className={cn(wideButton, "mt-3 border-dashed text-danger")}
            >
              Simulate failed payment
            </Button>
            <Button
              variant="secondary"
              size="lg"
              disabled={pending}
              onClick={() => onSimulate("pending")}
              className={cn(wideButton, "mt-3 border-dashed")}
            >
              Simulate pending payment
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
