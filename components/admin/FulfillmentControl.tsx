"use client";

import { useRouter } from "next/navigation";
import { useId, useLayoutEffect, useState, useTransition } from "react";
import { Field, describedBy, inputClass } from "@/components/forms/fields";
import { FULFILLMENT_LABELS } from "@/components/orders/status";
import { Button } from "@/components/ui/Button";
import { updateFulfillmentStatusAction } from "@/lib/orders/actions";
import type { FulfillmentStatus, PaidFulfillmentStatus, PaymentStatus } from "@/lib/orders/types";
import { cn } from "@/lib/utils";

const CHOICES: PaidFulfillmentStatus[] = ["processing", "delivered"];
const NOT_SENT = "We couldn't reach the server. Check your connection and try again.";

type Props = { orderId: string; current: FulfillmentStatus; paymentStatus: PaymentStatus };

/**
 * Changes how far a paid demo order has been "delivered". Disabled until the
 * demo payment has succeeded; the server action refuses that on its own too.
 * While saving, and for "Mark delivered" once delivered, the buttons are only
 * `aria-disabled`, so keyboard focus stays on them.
 */
export function FulfillmentControl({ orderId, current, paymentStatus }: Props) {
  const id = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  /** A choice made in the select but not saved. */
  const [draft, setDraft] = useState<PaidFulfillmentStatus | null>(null);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const paid = paymentStatus === "demo_success";
  const choice = draft ?? (current === "delivered" ? "delivered" : "processing");
  const reasonId = `${id}-reason`;

  // Cache Components hides this page on navigation instead of unmounting it: an
  // old result or an unsaved choice must not be waiting on the next visit.
  useLayoutEffect(
    () => () => {
      setDraft(null);
      setResult(null);
    },
    [],
  );

  function save(status: PaidFulfillmentStatus) {
    if (!paid || pending) return;
    setResult(null);
    startTransition(async () => {
      try {
        const response = await updateFulfillmentStatusAction({ orderId, status });
        if (!response.ok) {
          setResult({ ok: false, message: response.error });
          return;
        }
        setDraft(null);
        setResult({ ok: true, message: `Saved: ${FULFILLMENT_LABELS[status]}.` });
        // The page's own copy of the status is rendered on the server.
        router.refresh();
      } catch {
        setResult({ ok: false, message: NOT_SENT });
      }
    });
  }

  const about = describedBy(!paid && reasonId);

  return (
    <section aria-labelledby={`${id}-heading`} className="rounded-lg border border-line bg-surface p-4 sm:p-5">
      <h2 id={`${id}-heading`} className="type-h3 text-navy">
        Demo fulfillment
      </h2>
      <p className="type-body mt-1 text-ink">
        Current status: <span className="font-semibold">{FULFILLMENT_LABELS[current]}</span>
      </p>
      <p id={reasonId} className="type-meta mt-1">
        {paid
          ? "This only updates the test record. Nothing is sent to anyone."
          : "Fulfillment can be changed once the demo payment has succeeded."}
      </p>
      <form
        className="mt-4 flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          save(choice);
        }}
      >
        <div className="min-w-0 grow sm:max-w-60">
          <Field id={`${id}-status`} label="Fulfillment status" errorId={`${id}-status-error`}>
            <select
              id={`${id}-status`}
              value={paid ? choice : current}
              onChange={(event) => setDraft(event.target.value as PaidFulfillmentStatus)}
              disabled={!paid}
              aria-describedby={about}
              className={cn(inputClass, "h-10 disabled:opacity-60")}
            >
              {(paid ? CHOICES : [current]).map((status) => (
                <option key={status} value={status}>
                  {FULFILLMENT_LABELS[status]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Button
          type="submit"
          variant="secondary"
          disabled={!paid}
          aria-disabled={pending || undefined}
          aria-describedby={about}
        >
          Save
        </Button>
        <Button
          disabled={!paid}
          aria-disabled={pending || current === "delivered" || undefined}
          aria-describedby={about}
          onClick={() => {
            if (current !== "delivered") save("delivered");
          }}
        >
          Mark delivered
        </Button>
      </form>
      <p role="status" className={cn("mt-3 text-sm font-medium", result?.ok === false ? "text-danger" : "text-success")}>
        {pending ? "Saving…" : result?.message}
      </p>
    </section>
  );
}
