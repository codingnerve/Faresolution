"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { CardPaymentForm } from "@/components/checkout/CardPaymentForm";
import { PaymentPanel } from "@/components/checkout/PaymentPanel";
import { PaymentSummary } from "@/components/checkout/PaymentSummary";
import { FormAlert, fixFieldsTitle } from "@/components/forms/fields";
import { payOrderAction, type PayOrderResult } from "@/lib/orders/actions";
import { hasUsedAllPaymentAttempts, isClosedToPayment, PAYMENT_LIMIT_MESSAGE } from "@/lib/orders/limits";
import type { Order, PaymentOutcome } from "@/lib/orders/types";

const FAILED = "Payment failed (demo). Nothing was charged";
const DECLINED = "The test card was declined. Nothing was charged";
const UNREACHABLE = "We couldn't reach the demo checkout. Check your connection and try again.";

/** How long the processing steps stay up at least, so a fast answer does not flash past. */
export const MIN_PROCESSING_MS = 1500;

type PaymentStep = { confirmationPath: string } | { error: string; exhausted: boolean };

/** What the page does with the server's answer: move on, or say what happened and whether another try is left. */
export function nextPaymentStep(result: PayOrderResult): PaymentStep {
  if (!result.ok) return { error: result.error, exhausted: result.error === PAYMENT_LIMIT_MESSAGE };
  if (isClosedToPayment(result.order)) return { confirmationPath: result.order.confirmationPath };
  const exhausted = hasUsedAllPaymentAttempts(result.order);
  const failed = result.order.paymentMethod === "card" ? DECLINED : FAILED;
  return { error: exhausted ? `${failed}. ${PAYMENT_LIMIT_MESSAGE}` : `${failed}, and you can try again.`, exhausted };
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * The pay page's only request: the order id and the proposed outcome, nothing
 * else (no card details exist here to send). Resolves no sooner than `minimumMs`.
 */
export async function requestPayment(
  orderId: string,
  requestedOutcome: PaymentOutcome,
  minimumMs = MIN_PROCESSING_MS,
): Promise<PaymentStep> {
  const [result] = await Promise.all([payOrderAction({ orderId, requestedOutcome }), wait(minimumMs)]);
  return nextPaymentStep(result);
}

/** Runs the simulation for an unpaid order and moves on once the server says it succeeded or is pending. */
export function PaymentView({ order }: { order: Order }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  /** Where an order with a submitted payment continues; set until the browser gets there. */
  const [nextPath, setNextPath] = useState<string | null>(null);
  /** Learnt from an answer on this page; `order` only knows how things stood when it loaded. */
  const [usedUp, setUsedUp] = useState(false);
  const exhausted = usedUp || hasUsedAllPaymentAttempts(order);
  const message = error ?? (exhausted ? PAYMENT_LIMIT_MESSAGE : null);
  const inFlight = useRef(false);
  const visible = useRef(true);
  const errorRef = useRef<HTMLDivElement>(null);

  // Cache Components hides this page on navigation instead of unmounting it, so
  // a return visit must not still be showing the last attempt's result.
  useLayoutEffect(() => {
    visible.current = true;
    return () => {
      visible.current = false;
      setNextPath(null);
      setError(null);
    };
  }, []);

  // The pressed button was disabled while paying, which drops keyboard focus: put it on the result.
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  const simulate = (requestedOutcome: PaymentOutcome) => {
    if (inFlight.current) return;
    inFlight.current = true;
    // Cleared first, so a second identical failure is announced again.
    setError(null);
    startTransition(async () => {
      try {
        const step = await requestPayment(order.id, requestedOutcome);
        if ("error" in step) {
          setError(step.error);
          if (step.exhausted) setUsedUp(true);
          return;
        }
        // Someone who has already left this page is not pulled onward.
        if (!visible.current) return;
        setNextPath(step.confirmationPath);
        router.push(step.confirmationPath);
      } catch {
        setError(UNREACHABLE);
      } finally {
        inFlight.current = false;
      }
    });
  };

  if (nextPath) {
    return (
      <p role="status" className="type-body text-ink">
        Demo payment recorded.{" "}
        <Link href={nextPath} className="rounded-xs text-blue-ink underline underline-offset-2 hover:text-navy">
          Continue to your order confirmation
        </Link>
        .
      </p>
    );
  }

  return (
    // The summary comes first, so it sits above the payment on narrow screens and beside it on wide ones.
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start xl:gap-12">
      <PaymentSummary order={order} className="lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:col-start-2 lg:row-start-1" />
      <div className="min-w-0 lg:col-start-1 lg:row-start-1">
        <div ref={errorRef} tabIndex={-1} className={message ? "mb-6 rounded-lg" : undefined}>
          <FormAlert
            showSummary={false}
            items={[]}
            summaryTitle={(count) => fixFieldsTitle(count, "continuing")}
            retryMessage={message}
            fieldHref={(name) => `#${name}`}
            onJump={() => {}}
          />
        </div>
        {order.paymentMethod === "card" ? (
          <CardPaymentForm amountCents={order.totalCents} onSimulate={simulate} pending={pending} exhausted={exhausted} />
        ) : (
          <>
            <PaymentPanel order={order} onSimulate={simulate} pending={pending} exhausted={exhausted} />
            <p role="status" className="type-meta mt-3">
              {pending ? "Processing demo payment…" : null}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
