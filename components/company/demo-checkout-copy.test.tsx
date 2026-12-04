/**
 * The site's own account of what it keeps. The demo checkout saves customer
 * details on the server and the admin sign-in sets a cookie, so copy written
 * for a browser-only site must not creep back.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AboutPage from "@/app/about/page";
import ContactPage from "@/app/contact/page";
import PrivacyPage from "@/app/privacy/page";
import RefundPolicyPage from "@/app/refund-policy/page";
import TermsPage from "@/app/terms/page";
import { SAVED_PRODUCTS_KEY } from "@/components/product/SaveButton";
import { ADMIN_SESSION_COOKIE } from "@/lib/admin/session";
import { CART_STORAGE_KEY } from "@/lib/cart/store";
import { COUPON_STORAGE_KEY } from "@/lib/cart/useCouponCode";
import { COMPARE_KEY } from "@/lib/compare/useCompare";
import { MAX_STORED_ORDERS } from "@/lib/orders/limits";
import { SUBMISSIONS_STORAGE_KEY } from "@/lib/submissions";

/** Rendered text, without tags and with the entities the copy uses decoded. */
const text = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");

const privacy = () => text(renderToStaticMarkup(<PrivacyPage />));

describe("privacy policy", () => {
  it("lists every browser storage key and the admin cookie", () => {
    const page = privacy();
    for (const name of [
      SAVED_PRODUCTS_KEY,
      COMPARE_KEY,
      SUBMISSIONS_STORAGE_KEY,
      CART_STORAGE_KEY,
      COUPON_STORAGE_KEY,
      ADMIN_SESSION_COOKIE,
    ]) {
      expect(page).toContain(name);
    }
  });

  it("says what the demo checkout saves on the server and who can see it", () => {
    const page = privacy();
    expect(page).toContain("saved in a file on our server");
    expect(page).toContain("full name, email address, phone number and billing address");
    expect(page).toContain("The site’s admin can see all of this");
    expect(page).toContain("to anyone who has");
    expect(page).toContain("ask for your demo order details to be removed");
  });

  it("says what happens to what is typed into the test card form", () => {
    const page = privacy();
    expect(page).toContain("a card form that accepts only the test card numbers listed on it");
    expect(page).toContain("What you type in that form stays in your browser and is never sent to us or stored");
    expect(page).toContain("test card, PayPal or Razorpay");
    expect(page).toContain("What you type into its test card form is not sent or saved");
    expect(page).not.toContain("never asks for card, bank or password details");
    expect(page).toContain("Continue to test payment");
    expect(page).not.toContain("Continue to demo payment");
  });

  it("says how long demo orders are kept: a cap on their number, not a period", () => {
    const page = privacy();
    expect(page).toContain(`The demo store keeps at most ${MAX_STORED_ORDERS} orders`);
    expect(page).toContain("the oldest unpaid ones first, then the oldest others, as new ones arrive");
    expect(page).toContain("There is no time-based deletion");
    expect(page).toContain(`Demo orders saved on our server: at most ${MAX_STORED_ORDERS} are kept`);
    expect(page).not.toContain("retention period for demo orders");
    expect(page).not.toContain("does not delete them automatically");
    expect(page).not.toContain("are not deleted automatically");
  });

  it("leaves the owner's open legal points as they were", () => {
    const page = privacy();
    expect(page).toContain("legal basis for processing demo checkout details");
    expect(page).toContain(
      "At launch, personal information we hold will be protected with reasonable technical and organisational measures",
    );
  });

  it("no longer says that nothing reaches the server or that there are no cookies at all", () => {
    const page = privacy();
    expect(page).not.toContain("everything you enter is stored only in your own browser");
    expect(page).not.toContain("never sent to our server");
    expect(page).not.toContain("never leaves your device");
    expect(page).not.toContain("No cookies from our code");
    expect(page).not.toContain("sets no cookies and");
  });
});

describe("other pages", () => {
  it("terms describe the demo checkout", () => {
    const page = text(renderToStaticMarkup(<TermsPage />));
    expect(page).toContain("The demo checkout");
    expect(page).toMatch(/no money moves/i);
    expect(page).toContain("accepts only the test card numbers listed on it");
    expect(page).toContain("What you type in it stays in your browser and is never sent or stored");
    expect(page).toContain("sample price");
    expect(page).not.toContain("we never ask for card or bank details");
    expect(page).not.toContain("There are no accounts and nothing can be bought on the site.");
    expect(page).not.toContain("The site’s forms keep what you enter only in your browser");
  });

  it("the refund policy says a demo order has nothing to refund", () => {
    expect(text(renderToStaticMarkup(<RefundPolicyPage />))).toContain("a demo order has nothing to refund");
  });

  it("about and contact name the checkout as the exception to browser-only forms", async () => {
    const about = text(renderToStaticMarkup(await AboutPage()));
    expect(about).toContain("saved on our server");
    expect(about).not.toContain("the forms on the site keep what you enter only in your browser");
    const contact = text(renderToStaticMarkup(<ContactPage />));
    expect(contact).toContain("Only the demo checkout saves your details on our server");
    expect(contact).not.toContain("keeps nothing about you on a server");
  });

  it("dates the legal pages that changed", () => {
    for (const Page of [PrivacyPage, TermsPage, RefundPolicyPage]) {
      expect(text(renderToStaticMarkup(<Page />))).toContain("Last updated4 December 2026");
    }
  });
});
