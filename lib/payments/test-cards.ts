/**
 * The test cards the payment step accepts, and the pure rules for its card
 * form. Client-safe and side-effect free. These are publicly known test
 * numbers: no real card can be entered, because the number field only ever
 * holds a prefix of one of them. Whatever is typed stays in the browser; the
 * page passes on only the matched card's outcome.
 */
import type { PaymentOutcome } from "@/lib/orders/types";

export type CardBrand = "visa" | "mastercard";

export interface TestCard {
  /** 16 digits, no spaces. */
  number: string;
  brand: CardBrand;
  outcome: PaymentOutcome;
  /** What happens with this card, for the list of test cards. */
  result: string;
}

export const TEST_CARDS: readonly TestCard[] = [
  { number: "4242424242424242", brand: "visa", outcome: "success", result: "Payment succeeds" },
  { number: "5555555555554444", brand: "mastercard", outcome: "success", result: "Payment succeeds" },
  { number: "4000000000000002", brand: "visa", outcome: "failure", result: "Card declined" },
  { number: "5105105105105100", brand: "mastercard", outcome: "pending", result: "Payment pending" },
];

export const BRAND_NAMES: Record<CardBrand, string> = { visa: "Visa", mastercard: "Mastercard" };

/** The only security code the test cards take. */
export const TEST_CVV = "123";

export const CARD_NUMBER_LENGTH = 16;
export const MIN_NAME_LENGTH = 2;
export const MAX_NAME_LENGTH = 60;
/** How many years ahead an expiry date may be. */
const MAX_EXPIRY_YEARS = 20;

/** Shown whenever a digit or a paste is refused because it is not part of a listed test card. */
export const NOT_A_TEST_CARD =
  "Only the test card numbers listed on this page can be entered. Never enter a real card number here.";
export const DIGITS_ONLY = "Card numbers are digits only. Use one of the test cards listed on this page.";
/** Shown when a numeral is refused in the cardholder name, which is pictured on the card preview. */
export const NO_DIGITS_IN_NAME = "The cardholder name takes no numbers. Never enter a real card number here.";
/** Shown when anything but the test security code is refused. */
export const NOT_THE_TEST_CVV = `Only ${TEST_CVV}, the security code of every test card, can be entered. Never enter a real card's details here.`;

/** A refused edit. `count` goes up each time, so that the same message can be announced again. */
export interface Refusal {
  message: string;
  count: number;
}

export function nextRefusal(previous: Refusal | undefined, message: string): Refusal {
  return { message, count: (previous?.count ?? 0) + 1 };
}

/**
 * Whether the browser says an edit removed text. Only its own `inputType` counts:
 * a value that merely got shorter may be autofill or an IME replacing it.
 */
export function isDeletion(inputType: string | undefined): boolean {
  return inputType?.startsWith("delete") ?? false;
}

export type CardDigitsResult = { ok: true; digits: string } | { ok: false; reason: "not-digits" | "not-test-card" };

/** Spaces and hyphens are only separators; any other character is refused. */
const SEPARATORS = /[\s-]/g;

function isTestPrefix(digits: string): boolean {
  return TEST_CARDS.some((card) => card.number.startsWith(digits));
}

/**
 * What the number field may hold after an edit: the digits of `next` when they
 * are a prefix of a listed test card (or empty), otherwise a refusal. `next` is
 * the whole proposed field value, so a typed digit and a paste are judged alike.
 */
export function acceptCardDigits(next: string): CardDigitsResult {
  const digits = next.replace(SEPARATORS, "");
  if (!/^[0-9]*$/.test(digits)) return { ok: false, reason: "not-digits" };
  if (!isTestPrefix(digits)) return { ok: false, reason: "not-test-card" };
  return { ok: true, digits };
}

/**
 * The longest start of `digits` that is still a prefix of a listed card. A
 * deletion in the middle of the number keeps what comes before it.
 */
export function longestTestPrefix(digits: string): string {
  let length = 0;
  while (length < digits.length && isTestPrefix(digits.slice(0, length + 1))) length++;
  return digits.slice(0, length);
}

/** The number field after an edit of the given `inputType`: a deletion is trimmed to fit, anything else is judged. */
export function editCardDigits(next: string, inputType: string | undefined): CardDigitsResult {
  if (isDeletion(inputType)) return { ok: true, digits: longestTestPrefix(next.replace(/\D/g, "")) };
  return acceptCardDigits(next);
}

export type CvvResult = { ok: true; cvv: string } | { ok: false };

/** The security code field only ever holds a prefix of the test code; surrounding spaces are dropped. */
export function acceptCvv(next: string): CvvResult {
  const cvv = next.trim();
  return TEST_CVV.startsWith(cvv) ? { ok: true, cvv } : { ok: false };
}

/** The security code field after an edit: what comes before a deletion is kept, anything else is judged. */
export function editCvv(next: string, inputType: string | undefined): CvvResult {
  if (!isDeletion(inputType)) return acceptCvv(next);
  let length = 0;
  while (length < next.length && TEST_CVV.startsWith(next.slice(0, length + 1))) length++;
  return { ok: true, cvv: next.slice(0, length) };
}

/** A numeral in any script. */
const NUMERAL = new RegExp("\\p{N}", "u");

/** The cardholder name takes no numerals, so a card number cannot be written, or pictured, there. */
export function acceptCardName(next: string): { ok: true; name: string } | { ok: false } {
  return NUMERAL.test(next) ? { ok: false } : { ok: true, name: next };
}

/** "4242 4242 42" for "4242424242". */
export function formatCardNumber(digits: string): string {
  return digits.replace(/(\d{4})(?=\d)/g, "$1 ");
}

/** The brand the number starts like, or `null` before the first digit. */
export function detectBrand(digits: string): CardBrand | null {
  if (digits.startsWith("4")) return "visa";
  if (digits.startsWith("5")) return "mastercard";
  return null;
}

/** The listed card with exactly these digits, or `null`. */
export function matchTestCard(digits: string): TestCard | null {
  return TEST_CARDS.find((card) => card.number === digits) ?? null;
}

/** "MM/YY" as it is typed: digits only, at most four, a slash after the month; "4" reads as April. */
export function formatExpiry(raw: string): string {
  let digits = raw.replace(/\D/g, "").slice(0, 4);
  if (/^[2-9]/.test(digits)) digits = `0${digits}`.slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
}

export type ExpiryProblem = "missing" | "format" | "past" | "too-far";

/** Why an expiry date is not usable on `now` (local time), or `null`. A card is valid to the end of its month. */
export function expiryProblem(value: string, now: Date): ExpiryProblem | null {
  if (value === "") return "missing";
  const match = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(value);
  if (!match) return "format";
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  const thisYear = now.getFullYear();
  if (year < thisYear || (year === thisYear && month < now.getMonth() + 1)) return "past";
  if (year > thisYear + MAX_EXPIRY_YEARS) return "too-far";
  return null;
}

/** December, three years on: what "Use this card" fills in. */
export function suggestedExpiry(now: Date): string {
  return `12/${String((now.getFullYear() + 3) % 100).padStart(2, "0")}`;
}

export interface CardFields {
  /** Digits only, always a prefix of a listed card. */
  digits: string;
  name: string;
  expiry: string;
  cvv: string;
}

export type CardField = keyof CardFields;
export type CardErrors = Partial<Record<CardField, string>>;

/** In page order, for focusing the first problem. */
export const CARD_FIELD_ORDER: CardField[] = ["digits", "name", "expiry", "cvv"];

const EXPIRY_MESSAGES: Record<ExpiryProblem, string> = {
  missing: "Enter the expiry date as MM/YY.",
  format: "Enter the expiry date as MM/YY, for example 12/29.",
  past: "This expiry date has passed. Use this month or a later one.",
  "too-far": `Use an expiry date within the next ${MAX_EXPIRY_YEARS} years.`,
};

function numberProblem(digits: string): string | null {
  if (digits === "") return "Enter one of the test card numbers listed on this page.";
  if (!matchTestCard(digits)) return `Enter all ${CARD_NUMBER_LENGTH} digits of a listed test card.`;
  return null;
}

function nameProblem(name: string): string | null {
  if (!acceptCardName(name).ok) return "Enter the cardholder name without numbers.";
  const length = name.trim().length;
  if (length >= MIN_NAME_LENGTH && length <= MAX_NAME_LENGTH) return null;
  return `Enter the cardholder name, ${MIN_NAME_LENGTH} to ${MAX_NAME_LENGTH} characters.`;
}

/** Every problem with the card details, keyed by field in page order; empty when they can be used. */
export function validateCardFields(fields: CardFields, now: Date): CardErrors {
  const problems: Record<CardField, string | null> = {
    digits: numberProblem(fields.digits),
    name: nameProblem(fields.name),
    expiry: (() => {
      const problem = expiryProblem(fields.expiry, now);
      return problem && EXPIRY_MESSAGES[problem];
    })(),
    cvv: fields.cvv === TEST_CVV ? null : `Enter ${TEST_CVV}, the security code of every test card.`,
  };
  const errors: CardErrors = {};
  for (const field of CARD_FIELD_ORDER) {
    const problem = problems[field];
    if (problem) errors[field] = problem;
  }
  return errors;
}

/**
 * What the form passes on when it is submitted: the outcome of the matched test
 * card and nothing else, or the problems to show.
 */
export function cardOutcome(
  fields: CardFields,
  now: Date,
): { ok: true; outcome: PaymentOutcome } | { ok: false; errors: CardErrors } {
  const errors = validateCardFields(fields, now);
  const card = matchTestCard(fields.digits);
  if (Object.keys(errors).length > 0 || !card) return { ok: false, errors };
  return { ok: true, outcome: card.outcome };
}
