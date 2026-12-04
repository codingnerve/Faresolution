"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { PaymentPanel } from "@/components/checkout/PaymentPanel";
import { FormAlert, fixFieldsTitle } from "@/components/forms/fields";
import { payOrderAction, type PayOrderResult } from "@/lib/orders/actions";
import { hasUsedAllPaymentAttempts, isClosedToPayment, PAYMENT_LIMIT_MESSAGE } from "@/lib/orders/limits";
import type { Order, PaymentOutcome } from "@/lib/orders/types";

const FAILED = "Payment failed (demo). Nothing was charged, and you can try again.";
const FAILED_LAST = `Payment failed (demo). Nothing was charged. ${PAYMENT_LIMIT_MESSAGE}`;
const UNREACHABLE = "We couldn't reach the demo checkout. Check your connection and try again.";

/** What the page does with the server's answer: move on, or say what happened and whether another try is left. */
export function nextPaymentStep(
  result: PayOrderResult,
): { confirmationPath: string } | { error: string; exhausted: boolean } {
  if (!result.ok) return { error: result.error, exhausted: result.error === PAYMENT_LIMIT_MESSAGE };
  if (isClosedToPayment(result.order)) return { confirmationPath: result.order.confirmationPath };
  const exhausted = hasUsedAllPaymentAttempts(result.order);
  return { error: exhausted ? FAILED_LAST : FAILED, exhausted };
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
        const step = nextPaymentStep(await payOrderAction({ orderId: order.id, requestedOutcome }));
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
    <>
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
      <PaymentPanel order={order} onSimulate={simulate} pending={pending} exhausted={exhausted} />
      <p role="status" className="type-meta mt-3">
        {pending ? "Processing demo payment…" : null}
      </p>
    </>
  );
}
