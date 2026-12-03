// jsdom-free: lib/storage.ts's own tests show localStorage can be stubbed; reuse that style.
import { describe, expect, it, beforeEach } from "vitest";
import { addToCart, clearCart, readCart, removeFromCart, setCartQuantity } from "./store";

beforeEach(() => { clearCart(); });

describe("cart store", () => {
  it("adds a new line at quantity 1 by default", () => {
    addToCart("hubspot-crm");
    expect(readCart()).toEqual([{ slug: "hubspot-crm", quantity: 1 }]);
  });
  it("merges quantity when adding an existing slug again", () => {
    addToCart("hubspot-crm", 2);
    addToCart("hubspot-crm", 3);
    expect(readCart()).toEqual([{ slug: "hubspot-crm", quantity: 5 }]);
  });
  it("clamps quantity to MAX_ITEM_QUANTITY", () => {
    addToCart("hubspot-crm", 100);
    expect(readCart()[0].quantity).toBeLessThanOrEqual(20);
  });
  it("setCartQuantity replaces the quantity, removing the line at zero", () => {
    addToCart("hubspot-crm", 1);
    setCartQuantity("hubspot-crm", 4);
    expect(readCart()).toEqual([{ slug: "hubspot-crm", quantity: 4 }]);
    setCartQuantity("hubspot-crm", 0);
    expect(readCart()).toEqual([]);
  });
  it("removeFromCart drops the line", () => {
    addToCart("hubspot-crm");
    addToCart("asana");
    removeFromCart("hubspot-crm");
    expect(readCart()).toEqual([{ slug: "asana", quantity: 1 }]);
  });
  it("clearCart empties the list", () => {
    addToCart("hubspot-crm");
    clearCart();
    expect(readCart()).toEqual([]);
  });
});
