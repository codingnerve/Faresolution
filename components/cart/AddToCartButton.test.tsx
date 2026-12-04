import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AddToCartButton } from "@/components/cart/AddToCartButton";
import { QuantityStepper } from "@/components/cart/QuantityStepper";
import { PriceGlance } from "@/components/product/PriceGlance";
import { ProductHeader } from "@/components/product/ProductHeader";
import { MAX_ITEM_QUANTITY } from "@/lib/orders/pricing";
import { getProductProfile } from "@/lib/products/profile";

const DISCLOSURE = "Demo checkout: no real purchase or payment";

const input = (html: string) => html.match(/<input[^>]*>/)?.[0] ?? "";
const button = (html: string, label: string) =>
  html.match(new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`))?.[0] ?? "";
const stepper = (value: number) => renderToStaticMarkup(<QuantityStepper value={value} onChange={() => {}} />);

describe("AddToCartButton", () => {
  it("says plainly that the checkout is a demo, and ties that to the button", () => {
    const html = renderToStaticMarkup(<AddToCartButton slug="hubspot-crm" name="HubSpot CRM" />);
    const note = html.match(new RegExp(`<p[^>]*id="([^"]+)"[^>]*>${DISCLOSURE}</p>`));
    expect(note).not.toBeNull();
    expect(html).toContain(`aria-describedby="${note?.[1]}"`);
  });

  it("carries the disclosure into both product page placements", async () => {
    const profile = await getProductProfile("hubspot-crm");
    if (!profile) throw new Error("fixture missing");
    const { product, vendor, primaryCategory } = profile;
    expect(
      renderToStaticMarkup(<ProductHeader product={product} vendor={vendor} primaryCategory={primaryCategory} />),
    ).toContain(DISCLOSURE);
    expect(renderToStaticMarkup(<PriceGlance product={product} />)).toContain(DISCLOSURE);
  });
});

describe("QuantityStepper", () => {
  it("shows the value in a labelled number field bounded by the item limit", () => {
    const html = stepper(3);
    expect(input(html)).toContain('type="number"');
    expect(input(html)).toContain('value="3"');
    expect(input(html)).toContain('min="1"');
    expect(input(html)).toContain(`max="${MAX_ITEM_QUANTITY}"`);
    expect(html).toMatch(/<label[^>]*>Quantity<\/label>/);
  });

  it("keeps a visible keyboard focus ring on the field", () => {
    const classes = input(stepper(1));
    expect(classes).not.toMatch(/(?<![\w-])focus:outline-none/);
    expect(classes).toContain("focus-visible:outline-2");
  });

  it("disables the step button at each bound", () => {
    expect(button(stepper(1), "Decrease quantity")).toContain('disabled=""');
    expect(button(stepper(1), "Increase quantity")).not.toContain('disabled=""');
    expect(button(stepper(MAX_ITEM_QUANTITY), "Increase quantity")).toContain('disabled=""');
    expect(button(stepper(MAX_ITEM_QUANTITY), "Decrease quantity")).not.toContain('disabled=""');
  });
});
