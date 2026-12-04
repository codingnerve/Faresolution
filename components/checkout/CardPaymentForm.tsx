"use client";

import { Check, LoaderCircle, ShieldAlert, TriangleAlert } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { BrandMark, MastercardMark, VisaMark } from "@/components/checkout/CardBrandMarks";
import { CardPreview } from "@/components/checkout/CardPreview";
import { describedBy, Field, inputClass } from "@/components/forms/fields";
import { Button } from "@/components/ui/Button";
import { useMounted } from "@/lib/hooks/useMounted";
import { formatCents } from "@/lib/orders/format";
import type { PaymentOutcome } from "@/lib/orders/types";
import {
  acceptCardDigits,
  acceptCardName,
  acceptCvv,
  BRAND_NAMES,
  CARD_FIELD_ORDER,
  cardOutcome,
  detectBrand,
  DIGITS_ONLY,
  editCardDigits,
  editCvv,
  formatCardNumber,
  formatExpiry,
  MAX_NAME_LENGTH,
  nextRefusal,
  NO_DIGITS_IN_NAME,
  NOT_A_TEST_CARD,
  NOT_THE_TEST_CVV,
  suggestedExpiry,
  TEST_CARDS,
  TEST_CVV,
  validateCardFields,
  type CardDigitsResult,
  type CardErrors,
  type CardField,
  type CardFields,
  type CvvResult,
  type Refusal,
  type TestCard,
} from "@/lib/payments/test-cards";
import { cn } from "@/lib/utils";

const EMPTY: CardFields = { digits: "", name: "", expiry: "", cvv: "" };

/** What "Use this test card" puts in the name field when it is empty. */
const SAMPLE_NAME = "Test Customer";

/**
 * Every card input: no `name` (so no native submission could carry it), and
 * browsers and password managers are asked neither to fill nor to save it.
 */
const KEEP_OUT_AUTOFILL = {
  type: "text",
  autoComplete: "off",
  autoCorrect: "off",
  spellCheck: false,
  "data-1p-ignore": "true",
  "data-lpignore": "true",
  "data-bwignore": "true",
  "data-form-type": "other",
} as const;

const OUTCOME_STYLES: Record<PaymentOutcome, string> = {
  success: "bg-success",
  failure: "bg-danger",
  pending: "bg-amber",
};

const PROCESSING_STEPS = ["Checking the test card", "Authorising the test payment", "Recording the result"];
/** How long each step shows before the next; the last stays until the server answers. */
const STEP_MS = 550;

/** The proposed field value after `inserted` replaces the selection. */
function splice(input: HTMLInputElement, inserted: string): string {
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  return input.value.slice(0, start) + inserted + input.value.slice(end);
}

/** The fields that refuse input outright, so nothing real can be written in them. */
type GuardedField = "digits" | "name" | "cvv";

const numberRefusal = (reason: "not-digits" | "not-test-card") =>
  reason === "not-digits" ? DIGITS_ONLY : NOT_A_TEST_CARD;

/** Why `proposed` may not be a field's value, or `null`. */
const REFUSAL_OF: Record<GuardedField, (proposed: string) => string | null> = {
  digits: (proposed) => {
    const result = acceptCardDigits(proposed);
    return result.ok ? null : numberRefusal(result.reason);
  },
  name: (proposed) => (acceptCardName(proposed).ok ? null : NO_DIGITS_IN_NAME),
  cvv: (proposed) => (acceptCvv(proposed).ok ? null : NOT_THE_TEST_CVV),
};

/** The browser's own account of an edit; autofill may send an event without one. */
const inputTypeOf = (event: ChangeEvent<HTMLInputElement>) => (event.nativeEvent as Partial<InputEvent>).inputType;

/**
 * A callback ref that keeps `ref` and checks typing before it reaches the field,
 * so a refused character never shows.
 */
function useTypingGuard(
  ref: RefObject<HTMLInputElement | null>,
  field: GuardedField,
  refuse: (field: GuardedField, message: string) => void,
) {
  return useCallback(
    (input: HTMLInputElement | null) => {
      ref.current = input;
      if (!input) return;
      const check = (event: InputEvent) => {
        if (event.inputType !== "insertText" && event.inputType !== "insertReplacementText") return;
        const message = REFUSAL_OF[field](
          splice(input, event.data ?? event.dataTransfer?.getData("text/plain") ?? ""),
        );
        if (message) {
          event.preventDefault();
          refuse(field, message);
        }
      };
      input.addEventListener("beforeinput", check);
      return () => {
        input.removeEventListener("beforeinput", check);
        ref.current = null;
      };
    },
    [ref, field, refuse],
  );
}

/**
 * Why the last edit of a field was refused. The region is always there; each
 * refusal puts a new element in it, so a repeat of the same one is announced too.
 */
export function RefusalAlert({ id, refusal }: { id: string; refusal: Refusal | undefined }) {
  return (
    <div role="alert" id={id}>
      {refusal && (
        <p
          key={refusal.count}
          className="mt-2 flex items-start gap-2 rounded-md border border-danger/30 bg-danger-tint px-3 py-2 text-[0.8125rem] font-medium text-danger"
        >
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={2} />
          {refusal.message}
        </p>
      )}
    </div>
  );
}

function TestModeBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-sm border border-amber-ink/25 bg-amber-tint px-2 py-1 text-xs font-semibold tracking-[0.06em] text-amber-ink uppercase">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-amber" />
      Test mode
    </span>
  );
}

/** An accessible step display for the moments the server takes; focus moves here from the pressed button. */
function ProcessingSteps({ amount }: { amount: string }) {
  const [step, setStep] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.focus();
    const timers = PROCESSING_STEPS.slice(1).map((_, i) => setTimeout(() => setStep(i + 1), STEP_MS * (i + 1)));
    return () => timers.forEach(clearTimeout);
  }, []);

  return (
    <div ref={ref} tabIndex={-1} className="rounded-lg outline-none">
      <p role="status" className="type-h3 text-navy">
        Processing test payment of {amount}
        <span className="sr-only">: {PROCESSING_STEPS[step]}</span>
      </p>
      <p className="type-meta mt-1">No money is charged. Please keep this page open.</p>
      <div className="mt-5 h-1 overflow-hidden rounded-full bg-line">
        <div
          className="h-full rounded-full bg-[linear-gradient(90deg,var(--color-blue),var(--color-violet))] transition-[width] duration-500 ease-out motion-reduce:transition-none"
          style={{ width: `${((step + 1) / PROCESSING_STEPS.length) * 100}%` }}
        />
      </div>
      <ol className="mt-5 space-y-3">
        {PROCESSING_STEPS.map((label, i) => {
          const state = i < step ? "done" : i === step ? "current" : "next";
          return (
            <li
              key={label}
              aria-current={state === "current" ? "step" : undefined}
              className={cn("flex items-center gap-3 text-sm", state === "next" ? "text-subtle" : "text-ink")}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full border",
                  state === "done" && "border-success bg-success text-white",
                  state === "current" && "border-blue bg-blue-tint text-blue-ink",
                  state === "next" && "border-line-strong bg-surface",
                )}
              >
                {state === "done" && <Check className="size-3.5" strokeWidth={3} />}
                {state === "current" && <LoaderCircle className="size-3.5 motion-safe:animate-spin" strokeWidth={2.5} />}
              </span>
              <span className={cn(state === "current" && "font-medium text-navy")}>
                {label}
                {state === "done" && <span className="sr-only"> (done)</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

type CardPaymentFormProps = {
  amountCents: number;
  /** Receives only the matched test card's outcome; the server decides and records the result. */
  onSimulate: (outcome: PaymentOutcome) => void;
  pending: boolean;
  /** No payment attempts are left: the form gives way to a link that starts again. */
  exhausted?: boolean;
};

/**
 * The card payment step. The number field only ever holds a prefix of a listed
 * test card, the security code field a prefix of the test code, and the name no
 * numerals: typing, pasting, dropping, autofill and IME input are all checked.
 * Card details live in this component's state only. They are cleared on submit,
 * when the page is hidden (Cache Components keeps it mounted) and when the
 * browser leaves the page; only the matched card's outcome is passed on.
 */
export function CardPaymentForm({ amountCents, onSimulate, pending, exhausted = false }: CardPaymentFormProps) {
  const id = useId();
  const mounted = useMounted();
  const [fields, setFields] = useState<CardFields>(EMPTY);
  const [errors, setErrors] = useState<CardErrors>({});
  const [submitted, setSubmitted] = useState(false);
  /** Why the last edit of a field was refused. */
  const [refusals, setRefusals] = useState<Partial<Record<GuardedField, Refusal>>>({});
  /** Said aloud after a test card is filled in. */
  const [filled, setFilled] = useState("");
  const [showBack, setShowBack] = useState(false);
  const focusNext = useRef<CardField | null>(null);
  const numberRef = useRef<HTMLInputElement | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const expiryRef = useRef<HTMLInputElement>(null);
  const cvvRef = useRef<HTMLInputElement>(null);
  const refs = { digits: numberRef, name: nameRef, expiry: expiryRef, cvv: cvvRef };

  const fieldId = (field: CardField) => `${id}-${field}`;
  const errorId = (field: CardField) => `${id}-${field}-error`;
  const warningId = (field: GuardedField) => `${id}-${field}-warning`;
  const amount = formatCents(amountCents);
  const brand = detectBrand(fields.digits);

  const clearCard = useCallback(() => {
    // The DOM too: a hidden page re-renders late, and nothing should stay in it meanwhile.
    for (const ref of [numberRef, nameRef, expiryRef, cvvRef]) if (ref.current) ref.current.value = "";
    setFields(EMPTY);
    setErrors({});
    setSubmitted(false);
    setRefusals({});
    setFilled("");
    setShowBack(false);
  }, [numberRef, nameRef, expiryRef, cvvRef]);

  // Cache Components hides this page on navigation instead of unmounting it, and
  // the browser may keep it for Back: neither keeps what was typed.
  useLayoutEffect(() => {
    window.addEventListener("pagehide", clearCard);
    return () => {
      window.removeEventListener("pagehide", clearCard);
      clearCard();
    };
  }, [clearCard]);

  const refuse = useCallback((field: GuardedField, message: string) => {
    setRefusals((current) => ({ ...current, [field]: nextRefusal(current[field], message) }));
  }, []);
  const attachNumber = useTypingGuard(numberRef, "digits", refuse);
  const attachName = useTypingGuard(nameRef, "name", refuse);
  const attachCvv = useTypingGuard(cvvRef, "cvv", refuse);

  // After a refused submit, focus the first field to fix once its error is on screen.
  useEffect(() => {
    const field = focusNext.current;
    if (!field) return;
    focusNext.current = null;
    refs[field].current?.focus();
  });

  const update = (patch: Partial<CardFields>) => {
    const next = { ...fields, ...patch };
    setFields(next);
    if (submitted) setErrors(validateCardFields(next, new Date()));
  };

  const accept = (field: GuardedField, patch: Partial<CardFields>) => {
    setRefusals((current) => ({ ...current, [field]: undefined }));
    update(patch);
  };

  // Each stores an accepted value in its field, or refuses it and says why.
  const offerNumber = (result: CardDigitsResult) => {
    if (result.ok) accept("digits", { digits: result.digits });
    else refuse("digits", numberRefusal(result.reason));
  };
  const offerName = (proposed: string) => {
    const result = acceptCardName(proposed);
    if (result.ok) accept("name", { name: result.name });
    else refuse("name", NO_DIGITS_IN_NAME);
  };
  const offerCvv = (result: CvvResult) => {
    if (result.ok) accept("cvv", { cvv: result.cvv });
    else refuse("cvv", NOT_THE_TEST_CVV);
  };

  // `onChange` is the last check, for whatever got past `beforeinput` (autofill,
  // IME, other inputs): a refused value is not stored, and React puts the field back.
  const onNumberChange = (event: ChangeEvent<HTMLInputElement>) =>
    offerNumber(editCardDigits(event.target.value, inputTypeOf(event)));
  const onCvvChange = (event: ChangeEvent<HTMLInputElement>) =>
    offerCvv(editCvv(event.target.value, inputTypeOf(event)));

  const onNumberPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    offerNumber(acceptCardDigits(splice(event.currentTarget, event.clipboardData.getData("text/plain"))));
  };
  const onNumberDrop = (event: DragEvent<HTMLInputElement>) => {
    event.preventDefault();
    offerNumber(acceptCardDigits(event.dataTransfer.getData("text/plain")));
  };
  const onCvvPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    offerCvv(acceptCvv(splice(event.currentTarget, event.clipboardData.getData("text/plain").trim())));
  };
  const onCvvDrop = (event: DragEvent<HTMLInputElement>) => {
    event.preventDefault();
    offerCvv(acceptCvv(event.dataTransfer.getData("text/plain")));
  };
  // The name is otherwise left to the browser: only a paste or drop with numerals in it is stopped.
  const checkNameText = (event: { preventDefault: () => void }, text: string) => {
    if (acceptCardName(text).ok) return;
    event.preventDefault();
    refuse("name", NO_DIGITS_IN_NAME);
  };

  const fillTestCard = (card: TestCard) => {
    const next: CardFields = {
      digits: card.number,
      name: fields.name.trim() ? fields.name : SAMPLE_NAME,
      expiry: suggestedExpiry(new Date()),
      cvv: TEST_CVV,
    };
    setFields(next);
    setRefusals({});
    if (submitted) setErrors(validateCardFields(next, new Date()));
    setFilled(
      `${BRAND_NAMES[card.brand]} test card ending ${card.number.slice(-4)} filled in: ${card.result.toLowerCase()}.`,
    );
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const result = cardOutcome(fields, new Date());
    if (!result.ok) {
      setSubmitted(true);
      setErrors(result.errors);
      focusNext.current = CARD_FIELD_ORDER.find((field) => result.errors[field]) ?? null;
      return;
    }
    clearCard();
    onSimulate(result.outcome);
  };

  const headingId = `${id}-heading`;
  const listHeadingId = `${id}-test-cards`;

  const shell = (children: ReactNode) => (
    <section aria-labelledby={headingId} className="overflow-hidden rounded-lg border border-line bg-surface shadow-raised">
      <div aria-hidden="true" className="brand-rule" />
      <div className="p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id={headingId} className="type-h3 text-navy">
            Pay by card
          </h2>
          <TestModeBadge />
        </div>
        {children}
      </div>
    </section>
  );

  if (exhausted) {
    return shell(
      <>
        <p className="mt-4 flex items-start gap-3 rounded-md border border-line-strong bg-surface-alt px-4 py-3 text-sm text-ink">
          <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-ink" strokeWidth={2} />
          <span>This is a test checkout. No money is charged, and no further card payments can be tried on this order.</span>
        </p>
        <Button href="/cart" size="lg" className="mt-5 w-full">
          Start a new order
        </Button>
      </>,
    );
  }

  if (pending) {
    return shell(
      <div className="mt-6">
        <ProcessingSteps amount={amount} />
      </div>,
    );
  }

  const disabled = !mounted;
  const invalid = (field: CardField) => (errors[field] ? true : undefined);

  return shell(
    <>
      <div role="group" aria-labelledby={listHeadingId} className="mt-5 min-w-0">
        <h3 id={listHeadingId} className="type-label">
          Test cards
        </h3>
        <p className="type-meta mt-1">Only these numbers work. Any future expiry date, CVV 123 and any name without numbers.</p>
        <ul className="@container mt-3 divide-y divide-line rounded-md border border-line">
          {TEST_CARDS.map((card) => (
            <li key={card.number} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
              <span className="flex w-9 shrink-0 justify-center">
                <BrandMark brand={card.brand} className={card.brand === "visa" ? "text-sm text-blue-ink" : "h-4"} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-mono text-[0.8125rem] whitespace-nowrap text-navy tabular-nums">
                  {formatCardNumber(card.number)}
                </span>
                <span className="flex items-center gap-1.5 text-xs text-subtle">
                  <span aria-hidden="true" className={cn("size-1.5 rounded-full", OUTCOME_STYLES[card.outcome])} />
                  {card.result}
                </span>
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={disabled}
                onClick={() => fillTestCard(card)}
                aria-label={`Use this test card: ${BRAND_NAMES[card.brand]} ending ${card.number.slice(-4)}, ${card.result.toLowerCase()}`}
                className="w-full @md:w-auto"
              >
                Use this test card
              </Button>
            </li>
          ))}
        </ul>
        <p role="status" className="sr-only">
          {filled}
        </p>
      </div>

      {/* No action, `method="dialog"` and no names: even before hydration a native submit sends nothing anywhere. */}
      <form method="dialog" noValidate aria-label="Card details" onSubmit={submit} className="@container mt-8">
        {/* The preview comes first: above the fields while the form is narrow, beside them once both have room. */}
        <div className="grid grid-cols-1 gap-6 @min-[40rem]:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] @min-[40rem]:items-start">
          <CardPreview
            digits={fields.digits}
            name={fields.name}
            expiry={fields.expiry}
            cvv={fields.cvv}
            flipped={showBack}
            className="mx-auto @min-[40rem]:col-start-2 @min-[40rem]:row-start-1 @min-[40rem]:mt-6"
          />
          <div className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-5 @min-[40rem]:col-start-1 @min-[40rem]:row-start-1">
            <div className="col-span-2 min-w-0">
              <Field
                id={fieldId("digits")}
                label="Card number"
                hint="Only the test card numbers listed above can be entered."
                error={errors.digits}
                errorId={errorId("digits")}
              >
                {/* The brand marks sit inside the field only where a whole number still fits beside them. */}
                <div className="@container relative">
                  <input
                    ref={attachNumber}
                    id={fieldId("digits")}
                    {...KEEP_OUT_AUTOFILL}
                    inputMode="numeric"
                    placeholder="4242 4242 4242 4242"
                    disabled={disabled}
                    value={formatCardNumber(fields.digits)}
                    onChange={onNumberChange}
                    onPaste={onNumberPaste}
                    onDrop={onNumberDrop}
                    aria-required
                    aria-invalid={invalid("digits")}
                    aria-describedby={describedBy(
                      `${fieldId("digits")}-hint`,
                      refusals.digits && warningId("digits"),
                      errors.digits && errorId("digits"),
                    )}
                    className={cn(inputClass, "h-12 font-mono text-[0.9375rem] tracking-wide tabular-nums @min-[18.5rem]:pr-24")}
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none mt-2 flex items-center justify-end gap-2 @min-[18.5rem]:absolute @min-[18.5rem]:inset-y-0 @min-[18.5rem]:right-3 @min-[18.5rem]:mt-0"
                  >
                    <VisaMark
                      className={cn(
                        "text-sm text-blue-ink transition-opacity",
                        brand === "mastercard" ? "opacity-20" : brand === "visa" ? "opacity-100" : "opacity-50",
                      )}
                    />
                    <MastercardMark
                      className={cn(
                        "h-4 transition-opacity",
                        brand === "visa" ? "opacity-20" : brand === "mastercard" ? "opacity-100" : "opacity-50",
                      )}
                    />
                  </span>
                </div>
              </Field>
              <RefusalAlert id={warningId("digits")} refusal={refusals.digits} />
            </div>

            <div className="col-span-2 min-w-0">
              <Field id={fieldId("name")} label="Cardholder name" error={errors.name} errorId={errorId("name")}>
                <input
                  ref={attachName}
                  id={fieldId("name")}
                  {...KEEP_OUT_AUTOFILL}
                  maxLength={MAX_NAME_LENGTH}
                  disabled={disabled}
                  value={fields.name}
                  onChange={(event) => offerName(event.target.value)}
                  onPaste={(event) => checkNameText(event, event.clipboardData.getData("text/plain"))}
                  onDrop={(event) => checkNameText(event, event.dataTransfer.getData("text/plain"))}
                  aria-required
                  aria-invalid={invalid("name")}
                  aria-describedby={describedBy(refusals.name && warningId("name"), errors.name && errorId("name"))}
                  className={cn(inputClass, "h-12")}
                />
              </Field>
              <RefusalAlert id={warningId("name")} refusal={refusals.name} />
            </div>

            <div className="min-w-0">
              <Field id={fieldId("expiry")} label="Expiry date" hint="MM/YY" error={errors.expiry} errorId={errorId("expiry")}>
                <input
                  ref={expiryRef}
                  id={fieldId("expiry")}
                  {...KEEP_OUT_AUTOFILL}
                  inputMode="numeric"
                  placeholder="MM/YY"
                  disabled={disabled}
                  value={fields.expiry}
                  onChange={(event) => update({ expiry: formatExpiry(event.target.value) })}
                  aria-required
                  aria-invalid={invalid("expiry")}
                  aria-describedby={describedBy(`${fieldId("expiry")}-hint`, errors.expiry && errorId("expiry"))}
                  className={cn(inputClass, "h-12 font-mono tabular-nums")}
                />
              </Field>
            </div>

            <div className="min-w-0">
              <Field id={fieldId("cvv")} label="Security code" hint="CVV 123" error={errors.cvv} errorId={errorId("cvv")}>
                <input
                  ref={attachCvv}
                  id={fieldId("cvv")}
                  {...KEEP_OUT_AUTOFILL}
                  inputMode="numeric"
                  placeholder="123"
                  disabled={disabled}
                  value={fields.cvv}
                  onChange={onCvvChange}
                  onPaste={onCvvPaste}
                  onDrop={onCvvDrop}
                  onFocus={() => setShowBack(true)}
                  onBlur={() => setShowBack(false)}
                  aria-required
                  aria-invalid={invalid("cvv")}
                  aria-describedby={describedBy(
                    `${fieldId("cvv")}-hint`,
                    refusals.cvv && warningId("cvv"),
                    errors.cvv && errorId("cvv"),
                  )}
                  className={cn(inputClass, "h-12 font-mono tabular-nums")}
                />
              </Field>
            </div>
            {/* Across both columns: the message is too long for the security code's own. */}
            <div className="col-span-2 -mt-5 min-w-0">
              <RefusalAlert id={warningId("cvv")} refusal={refusals.cvv} />
            </div>
          </div>
        </div>

        <div className="mt-7 flex items-start gap-3 rounded-md border border-amber-ink/30 bg-amber-tint px-4 py-3 text-sm text-ink">
          <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-ink" strokeWidth={2} />
          <p>
            <strong className="font-semibold text-amber-ink">This is a test payment.</strong> No money is charged, and
            what you type here stays in your browser. Never enter a real card.
          </p>
        </div>

        <Button type="submit" size="lg" disabled={disabled} className="mt-5 h-auto min-h-12 w-full py-2 text-base whitespace-normal">
          Pay {amount} (test)
        </Button>
        <p className="type-meta mt-3 text-center">Only the test card&rsquo;s result is sent: succeeded, declined or pending.</p>
      </form>
    </>,
  );
}
