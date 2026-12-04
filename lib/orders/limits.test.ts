import { describe, expect, it } from "vitest";
import { findOrderLinesProblem, MAX_ORDER_LINES, ORDER_LINES_MESSAGES } from "./limits";
import { MAX_ITEM_QUANTITY } from "./pricing";

const lines = (count: number) => Array.from({ length: count }, (_, i) => ({ slug: `product-${i}`, quantity: 1 }));

describe("findOrderLinesProblem", () => {
  it("accepts a cart within the limits, including both edges", () => {
    expect(findOrderLinesProblem(lines(1))).toBeNull();
    expect(findOrderLinesProblem(lines(MAX_ORDER_LINES))).toBeNull();
    expect(findOrderLinesProblem([{ slug: "a", quantity: MAX_ITEM_QUANTITY }])).toBeNull();
  });

  it("names what is wrong", () => {
    expect(findOrderLinesProblem([])).toBe("empty");
    expect(findOrderLinesProblem(lines(MAX_ORDER_LINES + 1))).toBe("too-many-lines");
    for (const quantity of [0, -1, 1.5, MAX_ITEM_QUANTITY + 1, Number.NaN]) {
      expect(findOrderLinesProblem([{ slug: "a", quantity }]), String(quantity)).toBe("invalid-quantity");
    }
    expect(findOrderLinesProblem([{ slug: "a", quantity: 1 }, { slug: "a", quantity: 1 }])).toBe("duplicate");
  });

  it("has a message for every problem, stating the limits", () => {
    expect(ORDER_LINES_MESSAGES.empty).toContain("empty");
    expect(ORDER_LINES_MESSAGES["too-many-lines"]).toContain(String(MAX_ORDER_LINES));
    expect(ORDER_LINES_MESSAGES["invalid-quantity"]).toContain(String(MAX_ITEM_QUANTITY));
    expect(ORDER_LINES_MESSAGES.duplicate).toMatch(/twice/);
  });
});
