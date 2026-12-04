/**
 * The test-card form as it is first sent to the browser, and what its source
 * can do with card details. Typing and pasting are covered by the pure rules in
 * lib/payments/test-cards.test.ts and by the browser check in the task report.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CardPaymentForm, RefusalAlert } from "@/components/checkout/CardPaymentForm";
import { CardPreview } from "@/components/checkout/CardPreview";

const browser = vi.hoisted(() => ({ mounted: false }));
vi.mock("@/lib/hooks/useMounted", () => ({ useMounted: () => browser.mounted }));

beforeEach(() => {
  browser.mounted = false;
});

const form = (props: { pending?: boolean; exhausted?: boolean } = {}) =>
  renderToStaticMarkup(<CardPaymentForm amountCents={2160} onSimulate={() => {}} pending={false} {...props} />).replace(
    /&#x27;/g,
    "'",
  );
const inputs = (html: string) => html.match(/<input[^>]*>/g) ?? [];
const buttons = (html: string) => html.match(/<button[^>]*>/g) ?? [];

describe("CardPaymentForm", () => {
  it("labels the number, name, expiry and security code fields", () => {
    const html = form();
    for (const label of ["Card number", "Cardholder name", "Expiry date", "Security code"]) {
      const id = html.match(new RegExp(`<label[^>]*for="([^"]+)"[^>]*>${label}`))?.[1];
      expect(id, label).toBeDefined();
      expect(inputs(html).some((tag) => tag.includes(`id="${id}"`)), label).toBe(true);
    }
    expect(inputs(html)).toHaveLength(4);
  });

  it("gives no card input a name, and asks browsers and password managers not to fill or save them", () => {
    for (const tag of inputs(form())) {
      expect(tag).not.toMatch(/\sname=/);
      expect(tag).toContain('autoComplete="off"');
      expect(tag).toContain('data-1p-ignore="true"');
      expect(tag).toContain('data-lpignore="true"');
      expect(tag).toContain('data-bwignore="true"');
      expect(tag).toContain('data-form-type="other"');
      expect(tag).toContain('type="text"');
    }
    expect(form()).not.toMatch(/cc-|password/);
  });

  it("cannot be typed into or submitted before the page has hydrated", () => {
    const html = form();
    for (const tag of inputs(html)) expect(tag).toContain('disabled=""');
    for (const tag of buttons(html)) expect(tag).toContain('disabled=""');
    browser.mounted = true;
    const live = form();
    for (const tag of inputs(live)) expect(tag).not.toContain('disabled=""');
    for (const tag of buttons(live)) expect(tag).not.toContain('disabled=""');
  });

  it("is a form that no native submission can send anywhere", () => {
    const tag = form().match(/<form[^>]*>/g) ?? [];
    expect(tag).toHaveLength(1);
    expect(tag[0]).toContain('method="dialog"');
    expect(tag[0]).not.toMatch(/\saction=/);
  });

  it("lists the four test cards, each with a button that fills it in", () => {
    const html = form();
    for (const number of ["4242 4242 4242 4242", "5555 5555 5555 4444", "4000 0000 0000 0002", "5105 1051 0510 5100"]) {
      expect(html).toContain(number);
    }
    for (const result of ["Payment succeeds", "Card declined", "Payment pending"]) expect(html).toContain(result);
    expect(html.match(/>Use this test card</g)).toHaveLength(4);
    expect(html).toContain("CVV 123");
  });

  it("says plainly before the pay button that this is a test and not to enter a real card", () => {
    const html = form();
    const notice = html.indexOf("No money is charged");
    expect(notice).toBeGreaterThan(-1);
    expect(html).toContain("Never enter a real card");
    const pay = html.indexOf("Pay $21.60 (test)");
    expect(pay).toBeGreaterThan(notice);
    expect(html.match(/<button[^>]*type="submit"[^>]*>/g)).toHaveLength(1);
  });

  it("shows only the processing steps while a payment runs", () => {
    const html = form({ pending: true });
    expect(inputs(html)).toEqual([]);
    expect(buttons(html)).toEqual([]);
    expect(html).toContain('role="status"');
    expect(html).toContain("Processing test payment");
  });

  it("gives way to a new order once no attempts are left", () => {
    const html = form({ exhausted: true });
    expect(inputs(html)).toEqual([]);
    expect(buttons(html)).toEqual([]);
    expect(html).toMatch(/<a[^>]*href="\/cart"[^>]*>Start a new order<\/a>/);
  });
});

describe("CardPreview", () => {
  it("is a picture only, marked as a test card, with placeholders until something is typed", () => {
    const html = renderToStaticMarkup(<CardPreview digits="" name="" expiry="" cvv="" flipped={false} />);
    expect(html).toMatch(/^<div[^>]*aria-hidden="true"/);
    expect(html).toContain("Test card");
    expect(html).toContain("•••• •••• •••• ••••");
    expect(html).toContain("MM/YY");
  });

  it("shows what is typed and the brand it starts like", () => {
    const visa = renderToStaticMarkup(<CardPreview digits="424242" name="Alex Tester" expiry="12/29" cvv="12" flipped={false} />);
    expect(visa).toContain("4242 42•• •••• ••••");
    expect(visa).toContain("Alex Tester");
    expect(visa).toContain("12/29");
    expect(visa).toContain('data-brand="visa"');
    const mastercard = renderToStaticMarkup(<CardPreview digits="5" name="" expiry="" cvv="" flipped />);
    expect(mastercard).toContain('data-brand="mastercard"');
  });
});

describe("RefusalAlert", () => {
  it("is an alert region that is there before there is anything to say", () => {
    expect(renderToStaticMarkup(<RefusalAlert id="w" refusal={undefined} />)).toBe('<div role="alert" id="w"></div>');
    expect(renderToStaticMarkup(<RefusalAlert id="w" refusal={{ message: "No.", count: 1 }} />)).toContain("No.");
  });

  it("puts a new element in the region for a repeated refusal, so it is announced again", () => {
    const message = (count: number) =>
      (RefusalAlert({ id: "w", refusal: { message: "No.", count } }).props as { children: { key: string } }).children.key;
    expect(message(1)).not.toBe(message(2));
  });
});

/** What card code must not contain: each entry with a line it has to catch. */
const FORBIDDEN: [RegExp, string][] = [
  [/\bfetch\s*\(/, "fetch (url)"],
  [/XMLHttpRequest/, "new XMLHttpRequest()"],
  [/sendBeacon/, "navigator.sendBeacon(url, digits)"],
  [/WebSocket/, "new WebSocket(url)"],
  [/EventSource/, "new EventSource(url)"],
  [/localStorage/, "localStorage.setItem('c', digits)"],
  [/sessionStorage/, "sessionStorage.setItem('c', digits)"],
  [/indexedDB/, "indexedDB.open('c')"],
  [/document\.cookie/, "document.cookie = digits"],
  [/postMessage/, "parent.postMessage(digits, '*')"],
  [/\bconsole\./, "console.log(digits)"],
  [/@\/lib\/orders\/actions/, 'from "@/lib/orders/actions"'],
  [/useRouter|router\.|location\.|history\./, "location.href = url"],
  [/navigator\s*\??\.\s*clipboard/, "navigator.clipboard.writeText(digits)"],
  [/window\s*\??\.\s*open\b/, "window.open(url)"],
  [/new\s+Image\b/, "new Image().src = url"],
  [/\bimport\s*\(/, 'await import("./send")'],
  [/["']use server["']/, "'use server';"],
];

describe("what the card form's code can do with card details", () => {
  const source = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
  const files = [
    "components/checkout/CardPaymentForm.tsx",
    "components/checkout/CardPreview.tsx",
    "components/checkout/CardBrandMarks.tsx",
    "lib/payments/test-cards.ts",
  ];

  it.each(FORBIDDEN)("looks for %s", (pattern, offending) => {
    expect(offending).toMatch(pattern);
  });

  it("looks for the clipboard, new windows, image requests, lazy imports and Server Functions", () => {
    const caught = (line: string) => FORBIDDEN.some(([pattern]) => pattern.test(line));
    for (const line of [
      "navigator.clipboard.readText()",
      "window.open('https://example.com/?c=' + digits)",
      "const pixel = new Image();",
      "const { send } = await import('@/lib/send');",
      '"use server"',
    ]) {
      expect(caught(line), line).toBe(true);
    }
    expect(caught('import { cn } from "@/lib/utils";')).toBe(false);
  });

  it.each(files)("%s sends, stores and logs nothing", (path) => {
    const code = source(path);
    for (const [forbidden] of FORBIDDEN) expect(code, `${path}: ${forbidden}`).not.toMatch(forbidden);
  });

  it("passes on nothing but the outcome", () => {
    const code = source("components/checkout/CardPaymentForm.tsx");
    expect(code).toMatch(/onSimulate: \(outcome: PaymentOutcome\) => void;/);
    expect(code.match(/onSimulate\(/g)).toEqual(["onSimulate("]);
    expect(code).toContain("onSimulate(result.outcome)");
  });
});
