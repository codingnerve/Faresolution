import { describe, expect, it } from "vitest";
import { parseOrderFilters } from "./filters";

const EMPTY = { q: "", status: "", dateFrom: "", dateTo: "" };

describe("parseOrderFilters", () => {
  it("asks the store for everything when there are no parameters", () => {
    expect(parseOrderFilters({})).toEqual({ values: EMPTY, filter: {}, ignored: [] });
  });

  it("treats a submitted but empty form as no filter", () => {
    expect(parseOrderFilters({ q: "   ", status: "", dateFrom: "", dateTo: "" })).toEqual({
      values: EMPTY,
      filter: {},
      ignored: [],
    });
  });

  it("passes the search, status and dates on to the store", () => {
    const parsed = parseOrderFilters({
      q: "  FR-ABC ",
      status: "demo_failed",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-04",
    });
    expect(parsed.filter).toEqual({
      query: "FR-ABC",
      paymentStatus: "demo_failed",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-04",
    });
    expect(parsed.values).toEqual({ q: "FR-ABC", status: "demo_failed", dateFrom: "2026-12-01", dateTo: "2026-12-04" });
    expect(parsed.ignored).toEqual([]);
  });

  it.each(["demo_success", "demo_failed", "demo_pending", "pending"])("filters by the payment status %s", (status) => {
    expect(parseOrderFilters({ status })).toMatchObject({ filter: { paymentStatus: status }, ignored: [] });
  });

  it("takes the first of a repeated parameter", () => {
    const parsed = parseOrderFilters({ q: ["alex", "jamie"], status: ["pending", "demo_success"], dateFrom: [] });
    expect(parsed.filter).toEqual({ query: "alex", paymentStatus: "pending" });
  });

  it.each(["shipped", "DEMO_SUCCESS", "__proto__", "constructor"])("ignores the unknown status %s and says so", (status) => {
    const parsed = parseOrderFilters({ status });
    expect(parsed.filter).toEqual({});
    expect(parsed.values.status).toBe("");
    expect(parsed.ignored).toEqual(["payment status"]);
  });

  it.each(["yesterday", "2026-13-01", "2026-02-30", "2026-1-4", "2026-12-04T10:00:00Z", "04/12/2026", "9999"])(
    "ignores the malformed date %s and says so",
    (date) => {
      const parsed = parseOrderFilters({ dateFrom: date, dateTo: date });
      expect(parsed.filter).toEqual({});
      expect(parsed.values).toEqual(EMPTY);
      expect(parsed.ignored).toEqual(["from date", "to date"]);
    },
  );

  it("accepts a real leap day", () => {
    expect(parseOrderFilters({ dateTo: "2028-02-29" }).filter).toEqual({ dateTo: "2028-02-29" });
  });

  it("cuts an enormous search down", () => {
    expect(parseOrderFilters({ q: "x".repeat(10_000) }).filter.query).toHaveLength(200);
  });

  it("reads only its own parameters", () => {
    expect(parseOrderFilters({ query: "alex", paymentStatus: "pending", page: "2" }).filter).toEqual({});
  });
});
