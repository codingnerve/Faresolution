import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CartPage, { metadata } from "@/app/cart/page";
import { CartItemRow } from "@/components/cart/CartItemRow";
import { CartSummary } from "@/components/cart/CartSummary";
import { CartView } from "@/components/cart/CartView";
import type { CartLine, UseCart } from "@/lib/cart/useCart";
import { computeOrderTotals } from "@/lib/orders/pricing";
import { brandedTitle, MAX_TITLE_LENGTH } from "@/lib/seo";

/** What the browser knows; the server render and hydration are `mounted: false` with no lines. */
const browser = vi.hoisted(() => ({ mounted: false, lines: [] as unknown[] }));

vi.mock("@/lib/hooks/useMounted", () => ({ useMounted: () => browser.mounted }));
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
  quantity: 3,
  lineTotalCents: 4500,
};

const SECOND: CartLine = { ...LINE, slug: "pipedrive", name: "Pipedrive", quantity: 1, lineTotalCents: 1500 };

const checkoutLink = (html: string) => html.match(/<a[^>]*href="\/checkout"[^>]*>/)?.[0];
const checkoutButton = (html: string) =>
  html.match(/<button[^>]*>(?:(?!<\/button>)[\s\S])*Proceed to checkout/)?.[0];
/** The text of each labelled amount row, e.g. "Subtotal$60.00". */
const rows = (html: string) =>
  [...html.matchAll(/<div[^>]*><dt[^>]*>(.*?)<\/dt><dd[^>]*>(.*?)<\/dd><\/div>/g)].map((m) => [m[1], m[2]]);

const summary = (props: { coupon?: string | null; error?: string | null; draft?: string } = {}) =>
  renderToStaticMarkup(
    <CartSummary
      totals={computeOrderTotals([{ unitPriceCents: 1500, quantity: 4 }], props.coupon ?? null)}
      couponCode={props.draft ?? ""}
      onCouponCodeChange={() => {}}
      onApplyCoupon={() => {}}
      couponError={props.error ?? null}
    />,
  );

beforeEach(() => {
  browser.mounted = false;
  browser.lines = [];
});

describe("CartItemRow", () => {
  const html = renderToStaticMarkup(<CartItemRow line={LINE} onQuantityChange={() => {}} onRemove={() => {}} />);

  it("shows the product, its unit price, quantity and line total", () => {
    expect(html).toContain('href="/products/hubspot-crm"');
    expect(html).toContain("HubSpot CRM");
    expect(html).toContain("$15.00 each");
    expect(html).not.toMatch(/demo|Sample price/i);
    expect(html).toContain('value="3"');
    expect(html).toContain("$45.00");
  });

  it("labels a sample price as one", () => {
    const sample = renderToStaticMarkup(
      <CartItemRow line={{ ...LINE, samplePrice: true }} onQuantityChange={() => {}} onRemove={() => {}} />,
    );
    expect(sample).toContain(">Sample price<");
  });

  it("names the quantity control and the remove button after the product", () => {
    expect(html).toMatch(/role="group"[^>]*aria-label="Quantity of HubSpot CRM"/);
    expect(html).toContain('aria-label="Remove HubSpot CRM from cart"');
  });
});

describe("CartSummary", () => {
  it("lists subtotal, tax and total, with no discount row until a code is applied", () => {
    expect(rows(summary())).toEqual([
      ["Subtotal", "$60.00"],
      ["Tax (8%)", "$4.80"],
      ["Total", "$64.80"],
    ]);
  });

  it("adds the discount row when the code is applied", () => {
    const html = summary({ coupon: "DEMO10" });
    expect(rows(html)).toEqual([
      ["Subtotal", "$60.00"],
      ["Discount (DEMO10)", "−$6.00"],
      ["Tax (8%)", "$4.32"],
      ["Total", "$58.32"],
    ]);
    expect(html).toMatch(/role="status"[^>]*>Code DEMO10 applied\.</);
  });

  it("offers a labelled code field with an Apply button", () => {
    const html = summary({ draft: "abc" });
    const id = html.match(/<label[^>]*for="([^"]+)"[^>]*>Coupon code<\/label>/)?.[1];
    expect(id).toBeDefined();
    expect(html).toMatch(new RegExp(`<input[^>]*id="${id}"[^>]*value="abc"`));
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*>Apply<\/button>/);
    expect(html).not.toContain('aria-invalid="true"');
  });

  it("shows the coupon error inline and ties it to the field", () => {
    const html = summary({ draft: "NOPE", error: "That code isn't valid." });
    const errorId = html.match(/<p[^>]*id="([^"]+)"[^>]*>That code isn&#x27;t valid\.<\/p>/)?.[1];
    expect(errorId).toBeDefined();
    expect(html).toMatch(new RegExp(`<input[^>]*aria-invalid="true"[^>]*aria-describedby="${errorId}"`));
  });

  it("leaves the test notice to the page, which has one already", () => {
    expect(summary()).not.toMatch(/simulated|no real/i);
  });
});

describe("CartView", () => {
  it("does not claim the cart is empty before the stored cart has been read", () => {
    const html = renderToStaticMarkup(<CartView />);
    expect(html).toContain("Checking this browser");
    expect(html).not.toContain("Your cart is empty");
    expect(html).not.toContain("$0.00");
  });

  it("shows the empty state with a way to the directory, and checkout disabled", () => {
    browser.mounted = true;
    const html = renderToStaticMarkup(<CartView />);
    expect(html).toContain("Your cart is empty");
    expect(html).toMatch(/<a[^>]*href="\/software"/);
    expect(checkoutButton(html)).toContain('disabled=""');
    expect(checkoutLink(html)).toBeUndefined();
  });

  it("lists every line with its totals and links to checkout", () => {
    browser.mounted = true;
    browser.lines = [LINE, SECOND];
    const html = renderToStaticMarkup(<CartView />);
    expect(html).toContain("HubSpot CRM");
    expect(html).toContain("Pipedrive");
    expect(html).toContain("4 items");
    expect(rows(html).at(-1)).toEqual(["Total", "$64.80"]);
    expect(html).not.toContain("Your cart is empty");
    expect(checkoutLink(html)).toBeDefined();
  });
});

describe("/cart page", () => {
  it("is kept out of search results, with a title that fits", () => {
    expect(metadata.robots).toEqual({ index: false, follow: true });
    expect(brandedTitle(metadata.title as string).length).toBeLessThanOrEqual(MAX_TITLE_LENGTH);
  });

  it("says visibly in the server render, once, that this is a test", () => {
    const html = renderToStaticMarkup(<CartPage />);
    expect(html).toMatch(/<h1[^>]*>Cart<\/h1>/);
    expect(html.match(/<aside[^>]*aria-label="About this checkout"/g)).toHaveLength(1);
    expect(html).toContain("Test checkout.");
    expect(html).toContain("nothing is bought, charged or delivered");
    expect(html.match(/simulated/gi)).toHaveLength(1);
  });
});
