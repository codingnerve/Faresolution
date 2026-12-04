import { describe, expect, it } from "vitest";
import { formatCents, formatTimestamp } from "./format";

describe("formatCents", () => {
  it("shows integer cents as dollars with two decimals", () => {
    expect(formatCents(0)).toBe("$0.00");
    expect(formatCents(5)).toBe("$0.05");
    expect(formatCents(1099)).toBe("$10.99");
    expect(formatCents(123456789)).toBe("$1,234,567.89");
  });
});

describe("formatTimestamp", () => {
  it("shows the stored UTC day and minute, and says it is UTC", () => {
    expect(formatTimestamp("2026-12-04T23:59:59.999Z")).toBe("2026-12-04 23:59 UTC");
  });
});
