import { describe, expect, it } from "vitest";
import { containsCardNumber } from "./card-number";

/** The same digits written with full-width numerals. */
const fullWidth = (text: string) => text.replace(/[0-9]/g, (d) => String.fromCharCode(0xff10 + Number(d)));

describe("containsCardNumber", () => {
  it.each([
    ["bare", "4242424242424242"],
    ["spaced", "4242 4242 4242 4242"],
    ["hyphenated", "4242-4242-4242-4242"],
    ["dotted", "4242.4242.4242.4242"],
    ["mixed and repeated separators", "4242 - 4242..4242  -4242"],
    ["13 digits", "4222222222222"],
    ["15 digits", "3782 822463 10005"],
    ["19 digits", "6304 0000 0000 0000 000"],
    ["inside words", "card4242424242424242please"],
    ["inside a sentence", "Flat 2, my card is 5555 5555 5555 4444, thanks"],
    ["in an email address", "4242424242424242@example.com"],
    ["after other separated digits", "12 4242 4242 4242 4242"],
    ["before other separated digits", "4242 4242 4242 4242 123"],
    ["inside a longer unbroken run", "99942424242424242429999"],
    ["full-width digits", fullWidth("4242 4242 4242 4242")],
    ["full-width digits and separators", "４２４２－４２４２．４２４２\u3000４２４２"],
    ["no-break spaces", "4242\u00a04242\u00a04242\u00a04242"],
    ["typographic dashes", "4242\u20134242\u20114242\u22124242"],
    ["invisible characters", "4242\u200b4242\u00ad4242\u200d4242"],
    ["tabs and line breaks", "4242\t4242\n4242\r\n4242"],
  ])("finds a card number: %s", (_label, value) => {
    expect(containsCardNumber(value)).toBe(true);
  });

  it.each([
    "",
    "Jamie Lee",
    "jamie2024@example.com",
    "+91 90000 00000",
    "+1 555 0100 0100",
    "+44 (0)20 7946 0958",
    "(022) 2345-6789 ext. 1234",
    "+91 90000 00000 / +91 90000 00001",
    "62701",
    "12345-6789",
    "110001",
    "SW1A 1AA",
    "K1A 0B1",
    "100-0001",
    "1 Main St",
    "Flat 12, 3rd Floor, 221B Baker Street",
    "Plot No. 45-46, Sector 18, Phase 2, Gurugram 122015",
    "Unit 4, 1200-1210 Highway 101",
  ])("passes an ordinary value: %j", (value) => {
    expect(containsCardNumber(value)).toBe(false);
  });

  it("needs the Luhn check to pass", () => {
    expect(containsCardNumber("4222222222223")).toBe(false);
  });

  it("needs at least 13 digits, even when they pass the Luhn check", () => {
    expect(containsCardNumber("4242 4242 4242")).toBe(false);
  });

  it("does not join digits across other characters", () => {
    expect(containsCardNumber("4242 4242, 4242 4242")).toBe(false);
    expect(containsCardNumber("4242 4242 / 4242 4242")).toBe(false);
    expect(containsCardNumber("4242a4242b4242c4242")).toBe(false);
  });

  it("copes with a very long value", () => {
    expect(containsCardNumber("x1 ".repeat(100_000))).toBe(false);
    expect(containsCardNumber(`${"a".repeat(300_000)}4242424242424242`)).toBe(true);
  });
});
