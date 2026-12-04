import { describe, expect, it } from "vitest";
import {
  acceptCardDigits,
  acceptCardName,
  acceptCvv,
  cardOutcome,
  CARD_FIELD_ORDER,
  detectBrand,
  editCardDigits,
  editCvv,
  expiryProblem,
  formatCardNumber,
  formatExpiry,
  isDeletion,
  longestTestPrefix,
  matchTestCard,
  nextRefusal,
  NO_DIGITS_IN_NAME,
  NOT_A_TEST_CARD,
  NOT_THE_TEST_CVV,
  suggestedExpiry,
  TEST_CARDS,
  TEST_CVV,
  validateCardFields,
  type CardFields,
} from "@/lib/payments/test-cards";

/** 4 December 2026, local time. */
const NOW = new Date(2026, 11, 4);

const VALID: CardFields = { digits: "4242424242424242", name: "Alex Tester", expiry: "12/29", cvv: "123" };

describe("TEST_CARDS", () => {
  it("lists exactly the four public test numbers, their brands and outcomes", () => {
    expect(TEST_CARDS.map(({ number, brand, outcome }) => [number, brand, outcome])).toEqual([
      ["4242424242424242", "visa", "success"],
      ["5555555555554444", "mastercard", "success"],
      ["4000000000000002", "visa", "failure"],
      ["5105105105105100", "mastercard", "pending"],
    ]);
    expect(TEST_CVV).toBe("123");
  });
});

describe("acceptCardDigits", () => {
  it("accepts the empty field and every prefix of a listed card", () => {
    expect(acceptCardDigits("")).toEqual({ ok: true, digits: "" });
    for (const card of TEST_CARDS) {
      for (let length = 1; length <= card.number.length; length++) {
        expect(acceptCardDigits(card.number.slice(0, length))).toEqual({ ok: true, digits: card.number.slice(0, length) });
      }
    }
  });

  it("reads the field's own spacing, and spaced or hyphenated pastes, as the digits alone", () => {
    expect(acceptCardDigits("4242 4242 42")).toEqual({ ok: true, digits: "4242424242" });
    expect(acceptCardDigits("5555-5555-5555-4444")).toEqual({ ok: true, digits: "5555555555554444" });
    expect(acceptCardDigits(" 4000 0000 0000 0002 ")).toEqual({ ok: true, digits: "4000000000000002" });
  });

  it("rejects any digit that leaves the listed cards, typed or pasted", () => {
    for (const value of ["1", "3", "6", "41", "4111111111111111", "5105 1051 0510 5101", "4242 4242 4242 4243"]) {
      expect(acceptCardDigits(value), value).toEqual({ ok: false, reason: "not-test-card" });
    }
  });

  it("rejects anything longer than a listed card", () => {
    expect(acceptCardDigits("42424242424242424")).toEqual({ ok: false, reason: "not-test-card" });
  });

  it("rejects letters, symbols and non-ASCII digits", () => {
    for (const value of ["a", "4242a", "4242.4242", "４２４２", "٤٢", "4242​"]) {
      expect(acceptCardDigits(value), value).toEqual({ ok: false, reason: "not-digits" });
    }
  });
});

describe("longestTestPrefix", () => {
  it("keeps the digits up to where they leave every listed card", () => {
    expect(longestTestPrefix("4244242")).toBe("424");
    expect(longestTestPrefix("4242424242424242")).toBe("4242424242424242");
    expect(longestTestPrefix("9")).toBe("");
    expect(longestTestPrefix("")).toBe("");
  });
});

describe("formatCardNumber", () => {
  it("groups digits in fours", () => {
    expect(formatCardNumber("")).toBe("");
    expect(formatCardNumber("4242")).toBe("4242");
    expect(formatCardNumber("42424")).toBe("4242 4");
    expect(formatCardNumber("4242424242424242")).toBe("4242 4242 4242 4242");
  });
});

describe("detectBrand", () => {
  it("knows Visa from a leading 4 and Mastercard from a leading 5", () => {
    expect(detectBrand("")).toBeNull();
    expect(detectBrand("4")).toBe("visa");
    expect(detectBrand("4000")).toBe("visa");
    expect(detectBrand("5")).toBe("mastercard");
    expect(detectBrand("5105")).toBe("mastercard");
  });
});

describe("matchTestCard", () => {
  it("matches only a complete listed number", () => {
    expect(matchTestCard("4242424242424242")?.outcome).toBe("success");
    expect(matchTestCard("5555555555554444")?.outcome).toBe("success");
    expect(matchTestCard("4000000000000002")?.outcome).toBe("failure");
    expect(matchTestCard("5105105105105100")?.outcome).toBe("pending");
    expect(matchTestCard("424242424242424")).toBeNull();
    expect(matchTestCard("4111111111111111")).toBeNull();
    expect(matchTestCard("")).toBeNull();
  });
});

describe("formatExpiry", () => {
  it("keeps up to four digits and adds the slash after the month", () => {
    expect(formatExpiry("")).toBe("");
    expect(formatExpiry("1")).toBe("1");
    expect(formatExpiry("12")).toBe("12");
    expect(formatExpiry("123")).toBe("12/3");
    expect(formatExpiry("1229")).toBe("12/29");
    expect(formatExpiry("12/29")).toBe("12/29");
    expect(formatExpiry("12/2999")).toBe("12/29");
    expect(formatExpiry("ab12cd")).toBe("12");
  });

  it("reads a leading 2 to 9 as a one-digit month", () => {
    expect(formatExpiry("4")).toBe("04");
    expect(formatExpiry("429")).toBe("04/29");
  });
});

describe("expiryProblem", () => {
  it("accepts this month and later months", () => {
    expect(expiryProblem("12/26", NOW)).toBeNull();
    expect(expiryProblem("01/27", NOW)).toBeNull();
    expect(expiryProblem("12/46", NOW)).toBeNull();
  });

  it("refuses an empty, malformed, past or implausibly distant date", () => {
    expect(expiryProblem("", NOW)).toBe("missing");
    for (const value of ["1", "12", "12/2", "00/29", "13/29", "1229", "ab/cd"]) expect(expiryProblem(value, NOW), value).toBe("format");
    expect(expiryProblem("11/26", NOW)).toBe("past");
    expect(expiryProblem("12/25", NOW)).toBe("past");
    expect(expiryProblem("01/47", NOW)).toBe("too-far");
  });
});

describe("suggestedExpiry", () => {
  it("is a valid December a few years ahead", () => {
    expect(suggestedExpiry(NOW)).toBe("12/29");
    expect(expiryProblem(suggestedExpiry(NOW), NOW)).toBeNull();
  });
});

describe("validateCardFields", () => {
  it("passes a complete test card", () => {
    expect(validateCardFields(VALID, NOW)).toEqual({});
  });

  it("names each problem, in page order", () => {
    const errors = validateCardFields({ digits: "", name: " ", expiry: "", cvv: "" }, NOW);
    expect(Object.keys(errors)).toEqual(CARD_FIELD_ORDER);
    expect(CARD_FIELD_ORDER).toEqual(["digits", "name", "expiry", "cvv"]);
  });

  it("wants a whole listed number", () => {
    expect(validateCardFields({ ...VALID, digits: "424242" }, NOW).digits).toMatch(/16 digits/);
  });

  it("wants a name of 2 to 60 characters", () => {
    expect(validateCardFields({ ...VALID, name: "A" }, NOW).name).toBeDefined();
    expect(validateCardFields({ ...VALID, name: "  A  " }, NOW).name).toBeDefined();
    expect(validateCardFields({ ...VALID, name: "Al" }, NOW).name).toBeUndefined();
    expect(validateCardFields({ ...VALID, name: "x".repeat(60) }, NOW).name).toBeUndefined();
    expect(validateCardFields({ ...VALID, name: "x".repeat(61) }, NOW).name).toBeDefined();
  });

  it("wants a future expiry and the test security code", () => {
    expect(validateCardFields({ ...VALID, expiry: "11/26" }, NOW).expiry).toMatch(/passed/);
    expect(validateCardFields({ ...VALID, cvv: "999" }, NOW).cvv).toMatch(/123/);
    expect(validateCardFields({ ...VALID, cvv: "12" }, NOW).cvv).toMatch(/123/);
  });
});

describe("cardOutcome", () => {
  it("gives only the matched card's outcome, never the card itself", () => {
    const outcomes = TEST_CARDS.map((card) => cardOutcome({ ...VALID, digits: card.number }, NOW));
    expect(outcomes).toEqual([
      { ok: true, outcome: "success" },
      { ok: true, outcome: "success" },
      { ok: true, outcome: "failure" },
      { ok: true, outcome: "pending" },
    ]);
    for (const result of outcomes) expect(Object.keys(result).sort()).toEqual(["ok", "outcome"]);
  });

  it("gives the problems instead when anything is wrong", () => {
    const result = cardOutcome({ ...VALID, cvv: "000" }, NOW);
    expect(result.ok).toBe(false);
    expect(result).not.toHaveProperty("outcome");
    if (!result.ok) expect(Object.keys(result.errors)).toEqual(["cvv"]);
  });
});

describe("isDeletion", () => {
  it("is true only for a native input type that starts with delete", () => {
    for (const type of ["deleteContentBackward", "deleteContentForward", "deleteByCut", "deleteWordBackward"]) {
      expect(isDeletion(type), type).toBe(true);
    }
    for (const type of ["insertText", "insertReplacementText", "insertFromPaste", "insertCompositionText", "historyUndo", "", undefined]) {
      expect(isDeletion(type), String(type)).toBe(false);
    }
  });
});

describe("editCardDigits", () => {
  it("keeps what comes before a deletion inside the number", () => {
    expect(editCardDigits("4242 442", "deleteContentBackward")).toEqual({ ok: true, digits: "42424" });
    expect(editCardDigits("", "deleteByCut")).toEqual({ ok: true, digits: "" });
  });

  it("refuses a shorter value that did not come from a deletion, rather than truncating it", () => {
    for (const type of ["insertReplacementText", "insertCompositionText", "insertText", undefined]) {
      expect(editCardDigits("4111", type), String(type)).toEqual({ ok: false, reason: "not-test-card" });
    }
  });
});

describe("acceptCvv", () => {
  it("accepts only the empty field and prefixes of the test security code", () => {
    for (const value of ["", "1", "12", "123"]) expect(acceptCvv(value)).toEqual({ ok: true, cvv: value });
    expect(acceptCvv(" 123 ")).toEqual({ ok: true, cvv: "123" });
    for (const value of ["2", "13", "999", "1234", "12a", "4111111111111111", "１２３"]) {
      expect(acceptCvv(value), value).toEqual({ ok: false });
    }
  });

  it("keeps what comes before a deletion, and refuses anything else that does not fit", () => {
    expect(editCvv("13", "deleteContentBackward")).toEqual({ ok: true, cvv: "1" });
    expect(editCvv("23", "deleteContentForward")).toEqual({ ok: true, cvv: "" });
    expect(editCvv("9", "insertReplacementText")).toEqual({ ok: false });
    expect(editCvv("1", undefined)).toEqual({ ok: true, cvv: "1" });
    expect(editCvv("9", undefined)).toEqual({ ok: false });
  });
});

describe("acceptCardName", () => {
  it("accepts names without numbers", () => {
    for (const value of ["", "Alex Tester", "Zoë O'Neill-Smith Jr.", "李雷"]) {
      expect(acceptCardName(value), value).toEqual({ ok: true, name: value });
    }
  });

  it("refuses any numeral, so no card number can be written there", () => {
    for (const value of ["4111 1111 1111 1111", "Alex 4", "４１１１", "٤١١١", "Alex ④", "card4111111111111111"]) {
      expect(acceptCardName(value), value).toEqual({ ok: false });
    }
  });

  it("is enforced again when the fields are validated", () => {
    expect(validateCardFields({ ...VALID, name: "Alex 2" }, NOW).name).toMatch(/without numbers/i);
  });
});

describe("refusals", () => {
  it("all warn against entering anything real", () => {
    for (const message of [NOT_A_TEST_CARD, NO_DIGITS_IN_NAME, NOT_THE_TEST_CVV]) {
      expect(message).toMatch(/never enter a real card/i);
    }
  });

  it("are counted, so a repeated one is a new announcement", () => {
    const first = nextRefusal(undefined, "No.");
    expect(first).toEqual({ message: "No.", count: 1 });
    expect(nextRefusal(first, "No.")).toEqual({ message: "No.", count: 2 });
  });
});
