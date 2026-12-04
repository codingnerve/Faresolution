import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CheckoutPage, { metadata } from "@/app/checkout/page";
import { CheckoutForm } from "@/components/checkout/CheckoutForm";
import { CheckoutView } from "@/components/checkout/CheckoutView";
import type { CartLine, UseCart } from "@/lib/cart/useCart";
import { MAX_ORDER_LINES } from "@/lib/orders/limits";
import { computeOrderTotals } from "@/lib/orders/pricing";
import { brandedTitle, MAX_TITLE_LENGTH } from "@/lib/seo";
import { HONEYPOT_FIELD } from "@/lib/validation";

/** What the browser knows; the server render and hydration are `mounted: false` with no lines. */
const browser = vi.hoisted(() => ({ mounted: false, lines: [] as unknown[], coupon: null as string | null }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("@/lib/orders/actions", () => ({ createOrderAction: vi.fn() }));
vi.mock("@/lib/hooks/useMounted", () => ({ useMounted: () => browser.mounted }));
vi.mock("@/lib/cart/useCouponCode", () => ({
  useCouponCode: () => ({
    draft: browser.coupon ?? "",
    appliedCode: browser.coupon,
    error: null,
    setDraft: () => {},
    apply: () => {},
    clear: () => {},
  }),
}));
vi.mock("@/lib/cart/useCart", () => ({
  useCart: (): UseCart => {
    const lines = browser.lines as CartLine[];
    return {
      lines,
      itemCount: lines.reduce((sum, line) => sum + line.quantity, 0),
      totals: (couponCode) => computeOrderTotals(lines, couponCode),
      add: () => {},
      setQuantity: () => {},
      remove: () => {},
      clear: () => {},
    };
  },
}));

const LINE: CartLine = {
  slug: "hubspot-crm",
  name: "HubSpot CRM",
  brandColor: "#ff5c35",
  unitPriceCents: 1500,
  quantity: 4,
  lineTotalCents: 6000,
};

const form = (pending = false) => renderToStaticMarkup(<CheckoutForm onSubmit={() => {}} pending={pending} />);
const view = () => renderToStaticMarkup(<CheckoutView />);
const inputs = (html: string) => html.match(/<input[^>]*>/g) ?? [];

beforeEach(() => {
  browser.mounted = false;
  browser.lines = [];
  browser.coupon = null;
});

describe("CheckoutForm", () => {
  it("labels every contact and billing field, with the browser's autofill hints", () => {
    const html = form();
    const fields = [
      ["Full name", "name"],
      ["Email address", "email"],
      ["Phone number", "tel"],
      ["Address line 1", "address-line1"],
      ["Address line 2", "address-line2"],
      ["City", "address-level2"],
      ["State or region", "address-level1"],
      ["Postal code", "postal-code"],
      ["Country", "country-name"],
    ];
    for (const [label, autoComplete] of fields) {
      const id = html.match(new RegExp(`<label[^>]*for="([^"]+)"[^>]*>${label}`))?.[1];
      expect(id, label).toBeDefined();
      const input = inputs(html).find((tag) => tag.includes(`id="${id}"`));
      expect(input, label).toContain(`autoComplete="${autoComplete}"`);
    }
  });

  it("offers a test card (chosen first), PayPal and Razorpay as one radio choice, said once to contact no one", () => {
    const html = form();
    const radios = inputs(html).filter((tag) => tag.includes('type="radio"'));
    expect(radios.map((tag) => tag.match(/value="([^"]+)"/)?.[1])).toEqual(["card", "paypal", "razorpay"]);
    expect(new Set(radios.map((tag) => tag.match(/name="([^"]+)"/)?.[1])).size).toBe(1);
    expect(radios.filter((tag) => tag.includes('checked=""'))).toEqual([expect.stringContaining('value="card"')]);
    expect(html).not.toMatch(/>Simulated</);
    expect(html).toContain("No payment provider is contacted. Card payments take test card numbers only.");
    expect(html).toContain('src="/logos/paypal.svg"');
    expect(html).toContain("Razorpay");
  });

  it("asks for no card, bank or password details: test cards are entered on the payment step", () => {
    const html = form();
    const allowed = ["text", "email", "tel", "radio"];
    for (const tag of inputs(html)) expect(allowed).toContain(tag.match(/type="([^"]+)"/)?.[1]);
    expect(html).not.toMatch(/autoComplete="cc-|current-password|new-password/i);
    // The "card" radio's value names the method, not a field for card details.
    const fields = inputs(html).filter((tag) => !tag.includes('type="radio"'));
    expect(fields.join(" ")).not.toMatch(/card|cvv|cvc|iban|password|account/i);
  });

  it("carries a hidden honeypot, and its button names a test payment", () => {
    const html = form();
    expect(html).toContain(`name="${HONEYPOT_FIELD}"`);
    expect(html).toContain('aria-label="Checkout details"');
    expect(html).toContain(">Continue to test payment<");
    expect(form(true)).toContain(">Placing test order…<");
  });

  it("cannot be submitted again while an order is being placed", () => {
    const button = (html: string) => html.match(/<button[^>]*type="submit"[^>]*>/)?.[0];
    expect(button(form())).not.toContain('disabled=""');
    expect(button(form(true))).toContain('disabled=""');
  });
});

describe("CheckoutView", () => {
  it("does not claim the cart is empty before the stored cart has been read", () => {
    const html = view();
    expect(html).toContain("Checking this browser");
    expect(html).not.toContain("empty");
    expect(html).not.toContain("$0.00");
    expect(html).not.toContain("<form");
  });

  it("explains an empty cart and links to it instead of offering a $0 order", () => {
    browser.mounted = true;
    const html = view();
    expect(html).toContain("Your cart is empty");
    expect(html).toMatch(/<a[^>]*href="\/cart"/);
    expect(html).not.toContain("<form");
    expect(html).not.toContain("$0.00");
  });

  it.each([
    ["a quantity over the cap", [{ ...LINE, quantity: 999 }], "from 1 to 20"],
    ["a zero quantity", [{ ...LINE, quantity: 0 }], "from 1 to 20"],
    [
      "too many products",
      Array.from({ length: MAX_ORDER_LINES + 1 }, (_, i) => ({ ...LINE, slug: `product-${i}`, quantity: 1 })),
      `at most ${MAX_ORDER_LINES} products`,
    ],
  ])("explains %s and links to the cart", (_label, lines, message) => {
    browser.mounted = true;
    browser.lines = lines;
    const html = view();
    expect(html).toContain(message);
    expect(html).toMatch(/<a[^>]*href="\/cart"/);
    expect(html).not.toContain("<form");
  });

  it("shows the order, priced with the applied coupon, beside the form and not around it", () => {
    browser.mounted = true;
    browser.lines = [LINE];
    browser.coupon = "DEMO10";
    const html = view();
    expect(html).toContain("HubSpot CRM");
    expect(html).toContain("Discount (DEMO10)");
    expect(html).toContain("$58.32");
    expect(html).toContain('aria-label="Checkout details"');
    expect(html).not.toContain("Sample price");
    const forms = html.match(/<\/?form\b/g);
    expect(forms).toEqual(["<form", "</form", "<form", "</form"]);
  });
});

describe("CheckoutView with a sample price", () => {
  it("labels the line that has one", () => {
    browser.mounted = true;
    browser.lines = [{ ...LINE, samplePrice: true }];
    expect(view()).toContain(">Sample price<");
  });
});

describe("/checkout page", () => {
  it("is kept out of search results, with a title that fits", () => {
    expect(metadata.robots).toEqual({ index: false, follow: true });
    expect(brandedTitle(metadata.title as string).length).toBeLessThanOrEqual(MAX_TITLE_LENGTH);
  });

  it("says visibly in the server render that this is a test and where details are stored", () => {
    const html = renderToStaticMarkup(<CheckoutPage />);
    expect(html).toMatch(/<h1[^>]*>Checkout<\/h1>/);
    expect(html).toContain("This is a test.");
    expect(html).toContain("No real payment");
    expect(html).toContain("order store on our server");
  });

  it("says plainly who can see the details, and links to the privacy policy", () => {
    const html = renderToStaticMarkup(<CheckoutPage />);
    const notice = html.match(/<aside[^>]*aria-label="About this checkout"[\s\S]*?<\/aside>/)?.[0] ?? "";
    expect(notice.replace(/&#x27;/g, "'")).toContain(
      "Anyone who has your order’s link can see the name, email address and billing address on it.",
    );
    expect(notice).toMatch(/<a[^>]*href="\/privacy"[^>]*>privacy policy<\/a>/);
  });
});
