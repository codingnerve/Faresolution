"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { resolvePaymentAction, type ResolvePaymentRequest } from "@/lib/orders/actions";
import type { PaymentStatus } from "@/lib/orders/types";
import { cn } from "@/lib/utils";

const SAVED: Record<ResolvePaymentRequest["result"], string> = {
  success: "Saved: demo payment confirmed as successful.",
  failure: "Saved: demo payment marked as failed.",
};
const NOT_SENT = "We couldn't reach the server. Check your connection and try again.";

type Props = { orderId: string; paymentStatus: PaymentStatus };

/**
 * Settles a pending demo payment. It shows only for a pending order, or to report
 * what it has just done; the server action checks the session and the status on
 * its own. While saving, the buttons are only `aria-disabled`, so keyboard focus
 * stays on them.
 */
export function PaymentResolutionControl({ orderId, paymentStatus }: Props) {
  const id = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const resultRef = useRef<HTMLParagraphElement>(null);
  const open = paymentStatus === "demo_pending";

  // Cache Components hides this page on navigation instead of unmounting it: an
  // old result must not be waiting on the next visit.
  useLayoutEffect(() => () => setResult(null), []);

  // Once the order is settled the buttons go, taking keyboard focus with them: put it on the result.
  useEffect(() => {
    if (!open && result) resultRef.current?.focus();
  }, [open, result]);

  function resolve(choice: ResolvePaymentRequest["result"]) {
    if (pending) return;
    setResult(null);
    startTransition(async () => {
      try {
        const response = await resolvePaymentAction({ orderId, result: choice });
        setResult(response.ok ? { ok: true, message: SAVED[choice] } : { ok: false, message: response.error });
        // Also after a refusal: the order may have been settled elsewhere since this page loaded.
        router.refresh();
      } catch {
        setResult({ ok: false, message: NOT_SENT });
      }
    });
  }

  if (!open && !result) return null;

  return (
    <section aria-labelledby={`${id}-heading`} className="rounded-lg border border-line bg-surface p-4 sm:p-5">
      <h2 id={`${id}-heading`} className="type-h3 text-navy">
        Demo payment confirmation
      </h2>
      {open && (
        <>
          <p className="type-meta mt-1">
            This demo payment is pending. Settling it only updates the test record. Nothing is charged or sent.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button aria-disabled={pending || undefined} onClick={() => resolve("success")}>
              Confirm as successful
            </Button>
            <Button
              variant="secondary"
              className="text-danger"
              aria-disabled={pending || undefined}
              onClick={() => resolve("failure")}
            >
              Mark as failed
            </Button>
          </div>
        </>
      )}
      <p
        ref={resultRef}
        role="status"
        tabIndex={-1}
        className={cn("mt-3 text-sm font-medium", result?.ok === false ? "text-danger" : "text-success")}
      >
        {pending ? "Saving…" : result?.message}
      </p>
    </section>
  );
}
