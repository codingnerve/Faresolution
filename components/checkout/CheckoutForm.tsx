"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CreditCard } from "lucide-react";
import Image from "next/image";
import { useId, useState, type ReactNode } from "react";
import { get, useForm, type FieldErrors, type Path } from "react-hook-form";
import { MastercardMark, VisaMark } from "@/components/checkout/CardBrandMarks";
import { Field, FormAlert, HoneypotInput, describedBy, fixFieldsTitle, inputClass } from "@/components/forms/fields";
import { Button } from "@/components/ui/Button";
import type { PaymentMethod } from "@/lib/orders/types";
import { cn } from "@/lib/utils";
import {
  HONEYPOT_ERROR,
  HONEYPOT_FIELD,
  checkoutSchema,
  isHoneypotOnly,
  type CheckoutInput,
  type CheckoutValues,
} from "@/lib/validation";

interface TextInput {
  name: Path<CheckoutInput>;
  label: string;
  autoComplete: string;
  type?: "email" | "tel";
  optional?: boolean;
  /** Spans both columns of its fieldset. */
  wide?: boolean;
}

const CONTACT_FIELDS: TextInput[] = [
  { name: "name", label: "Full name", autoComplete: "name", wide: true },
  { name: "email", label: "Email address", autoComplete: "email", type: "email" },
  { name: "phone", label: "Phone number", autoComplete: "tel", type: "tel" },
];

const ADDRESS_FIELDS: TextInput[] = [
  { name: "billingAddress.line1", label: "Address line 1", autoComplete: "address-line1", wide: true },
  { name: "billingAddress.line2", label: "Address line 2", autoComplete: "address-line2", optional: true, wide: true },
  { name: "billingAddress.city", label: "City", autoComplete: "address-level2" },
  { name: "billingAddress.state", label: "State or region", autoComplete: "address-level1" },
  { name: "billingAddress.postalCode", label: "Postal code", autoComplete: "postal-code" },
  { name: "billingAddress.country", label: "Country", autoComplete: "country-name" },
];

/** In page order, for the error summary and for focusing the first problem. */
const ALL_FIELDS = [...CONTACT_FIELDS, ...ADDRESS_FIELDS];

const PAYMENT_OPTIONS: { value: PaymentMethod; mark: ReactNode }[] = [
  {
    value: "card",
    mark: (
      <>
        <CreditCard aria-hidden="true" className="size-5 shrink-0 text-navy" strokeWidth={1.75} />
        <span className="text-sm font-semibold text-navy">Card</span>
        <span className="flex items-center gap-1.5 pl-1">
          <VisaMark className="text-[0.8125rem] text-blue-ink" />
          <MastercardMark className="h-4" />
        </span>
      </>
    ),
  },
  {
    value: "paypal",
    mark: (
      <>
        <Image src="/logos/paypal.svg" alt="" width={256} height={302} unoptimized className="h-6 w-auto" />
        <span className="text-sm font-semibold text-navy">PayPal</span>
      </>
    ),
  },
  {
    // A plain text wordmark: we hold no official Razorpay asset and do not draw one.
    value: "razorpay",
    mark: (
      <span className="rounded-xs border border-line-strong px-2 py-1 text-sm font-bold text-navy">Razorpay</span>
    ),
  },
];

const EMPTY_VALUES: CheckoutInput = {
  name: "",
  email: "",
  phone: "",
  billingAddress: { line1: "", line2: "", city: "", state: "", postalCode: "", country: "" },
  [HONEYPOT_FIELD]: "",
};

type CheckoutFormProps = {
  /** Called with validated details; placing the order is the caller's job. */
  onSubmit: (values: CheckoutValues, paymentMethod: PaymentMethod) => void;
  pending: boolean;
};

/**
 * Contact details, billing address and the demo payment method. It never asks
 * for card, bank or password details: payment is simulated on a later step,
 * where a card order takes only the listed test card numbers.
 */
export function CheckoutForm({ onSubmit, pending }: CheckoutFormProps) {
  const id = useId();
  const fieldId = (name: string) => `${id}-${name.replace(".", "-")}`;
  const errorId = (name: string) => `${fieldId(name)}-error`;
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("card");
  const [retryNeeded, setRetryNeeded] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitted, isSubmitting },
  } = useForm<CheckoutInput, unknown, CheckoutValues>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: EMPTY_VALUES,
    // Focus is moved by onInvalid, in page order, as in the other forms.
    shouldFocusError: false,
  });

  const messageFor = (name: Path<CheckoutInput>) => (get(errors, name) as { message?: string } | undefined)?.message;
  const focusField = (name: string) => document.getElementById(fieldId(name))?.focus();

  const submit = (values: CheckoutValues) => {
    setRetryNeeded(false);
    onSubmit(values, paymentMethod);
  };

  const onInvalid = (invalid: FieldErrors<CheckoutInput>) => {
    const first = ALL_FIELDS.find((field) => get(invalid, field.name));
    if (first) {
      setRetryNeeded(false);
      focusField(first.name);
      return;
    }
    if (isHoneypotOnly(invalid)) {
      // Nothing is sent; the next attempt is a plain retry.
      setValue(HONEYPOT_FIELD, "");
      setRetryNeeded(true);
    }
  };

  const summaryItems = ALL_FIELDS.flatMap((field) => {
    const message = messageFor(field.name);
    return message ? [{ name: field.name, label: field.label, message }] : [];
  });

  const textInput = ({ name, label, autoComplete, type, optional, wide }: TextInput) => {
    const error = messageFor(name);
    return (
      <div key={name} className={cn("min-w-0", wide && "sm:col-span-2")}>
        <Field id={fieldId(name)} label={label} optional={optional} error={error} errorId={errorId(name)}>
          <input
            id={fieldId(name)}
            type={type ?? "text"}
            autoComplete={autoComplete}
            spellCheck={type === "email" ? false : undefined}
            aria-required={optional ? undefined : true}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy(error && errorId(name))}
            {...register(name)}
            className={cn(inputClass, "h-11")}
          />
        </Field>
      </div>
    );
  };

  return (
    <form
      noValidate
      aria-label="Demo checkout details"
      onSubmit={handleSubmit(submit, onInvalid)}
      className="relative space-y-8"
    >
      <FormAlert
        showSummary={isSubmitted && summaryItems.length > 0}
        items={summaryItems}
        summaryTitle={(count) => fixFieldsTitle(count, "continuing")}
        retryMessage={retryNeeded ? HONEYPOT_ERROR : null}
        fieldHref={(name) => `#${fieldId(name)}`}
        onJump={focusField}
      />

      <fieldset className="min-w-0">
        <legend className="type-h3 mb-4 text-navy">Contact details</legend>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">{CONTACT_FIELDS.map(textInput)}</div>
      </fieldset>

      <fieldset className="min-w-0">
        <legend className="type-h3 mb-4 text-navy">Billing address</legend>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">{ADDRESS_FIELDS.map(textInput)}</div>
      </fieldset>

      <fieldset className="min-w-0" aria-describedby={`${id}-payment-help`}>
        <legend className="type-h3 mb-1 text-navy">Payment method</legend>
        <p id={`${id}-payment-help`} className="type-meta mb-3">
          All three are simulated: no payment provider is contacted and nothing is charged. Card payments take test
          card numbers only.
        </p>
        <div className="grid grid-cols-1 gap-3">
          {PAYMENT_OPTIONS.map((option) => (
            <label
              key={option.value}
              className="flex min-h-16 cursor-pointer items-center gap-3 rounded-md border border-line-strong bg-surface p-4 transition-colors hover:border-muted/60 has-[:checked]:border-navy has-[:checked]:bg-surface-alt has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-blue"
            >
              <input
                type="radio"
                name={`${id}-payment`}
                value={option.value}
                checked={paymentMethod === option.value}
                onChange={() => setPaymentMethod(option.value)}
                className="size-4 shrink-0 accent-navy focus-visible:outline-none"
              />
              <span className="flex min-w-0 flex-1 items-center gap-2">{option.mark}</span>
              <span className="type-meta">
                Simulated
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <HoneypotInput id={fieldId("x")} registration={register(HONEYPOT_FIELD)} />

      <div className="border-t border-line pt-6">
        <p className="type-body max-w-2xl text-subtle">
          Demo only: no real payment is taken. The details above are saved in this demo&rsquo;s order store on our
          server, so made-up details are fine.
        </p>
        <Button type="submit" size="lg" disabled={pending || isSubmitting} className="mt-5 w-full sm:w-auto">
          {pending ? "Placing demo order…" : "Continue to demo payment"}
        </Button>
      </div>
    </form>
  );
}
