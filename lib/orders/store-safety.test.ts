/**
 * The order file holds personal data: who may read it, what a failed write
 * leaves behind and what an unreadable file puts into an error.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createOrderStore, type CreateOrderInput } from "./store";

/** The next write or rename fails once; every mkdir and write is noted. The real calls do the rest. */
const fault = vi.hoisted(() => ({
  on: null as "writeFile" | "rename" | null,
  calls: [] as { call: string; path: string; mode: unknown }[],
}));

vi.mock("node:fs/promises", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:fs/promises")>();
  const failure = (code: string) => Object.assign(new Error(`${code}: injected`), { code });
  return {
    ...real,
    mkdir: async (path: string, options: { recursive?: boolean; mode?: number }) => {
      fault.calls.push({ call: "mkdir", path, mode: options?.mode });
      return real.mkdir(path, options);
    },
    writeFile: async (path: string, data: string, options: { mode?: number }) => {
      fault.calls.push({ call: "writeFile", path, mode: options?.mode });
      if (fault.on === "writeFile") {
        fault.on = null;
        // A disk that fills up part way through: some bytes are already there.
        await real.writeFile(path, data.slice(0, 40), options);
        throw failure("ENOSPC");
      }
      return real.writeFile(path, data, options);
    },
    rename: async (from: string, to: string) => {
      if (fault.on === "rename") {
        fault.on = null;
        throw failure("EPERM");
      }
      return real.rename(from, to);
    },
  };
});

let root: string;
let dir: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "fr-orders-safety-"));
  dir = join(root, "data");
  fault.on = null;
  fault.calls = [];
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const INPUT: CreateOrderInput = {
  customer: {
    name: "Jamie Lee",
    email: "jamie@example.com",
    phone: "+1 555 0100",
    billingAddress: { line1: "1 Main St", city: "Springfield", state: "IL", postalCode: "62701", country: "US" },
  },
  items: [{ productSlug: "hubspot-crm", productName: "HubSpot CRM", unitPriceCents: 2000, quantity: 1 }],
  couponCode: null,
  subtotalCents: 2000,
  discountCents: 0,
  taxCents: 160,
  totalCents: 2160,
  paymentMethod: "paypal",
};

describe("order file permissions", () => {
  it("asks for an owner-only directory and owner-only files", async () => {
    await createOrderStore(dir).createOrder(INPUT);
    expect(fault.calls.filter((c) => c.call === "mkdir").map((c) => c.mode)).toEqual([0o700]);
    expect(fault.calls.filter((c) => c.call === "writeFile").map((c) => c.mode)).toEqual([0o600]);
  });

  // Windows has no POSIX permission bits: stat reports 0o666/0o777 whatever was asked for.
  it.skipIf(process.platform === "win32")("creates them owner-only on disk and leaves the parent alone", async () => {
    const parentMode = statSync(root).mode;
    const store = createOrderStore(dir);
    await store.createOrder(INPUT);
    expect(statSync(dir).mode & 0o777).toBe(0o700);
    expect(statSync(join(dir, "orders.json")).mode & 0o777).toBe(0o600);
    await store.createOrder(INPUT);
    expect(statSync(join(dir, "orders.json")).mode & 0o777).toBe(0o600);
    expect(statSync(root).mode).toBe(parentMode);
  });
});

describe("a failed write", () => {
  it.each(["writeFile", "rename"] as const)("leaves no temp file and the old orders intact when %s fails", async (step) => {
    const store = createOrderStore(dir);
    await store.createOrder(INPUT);
    const before = readFileSync(join(dir, "orders.json"), "utf8");
    fault.on = step;
    await expect(store.createOrder(INPUT)).rejects.toThrow("injected");
    expect(readdirSync(dir)).toEqual(["orders.json"]);
    expect(readFileSync(join(dir, "orders.json"), "utf8")).toBe(before);
    // The lock is not stuck behind the failure.
    await store.createOrder(INPUT);
    expect(await store.listOrders()).toHaveLength(2);
  });
});

describe("an unreadable order file", () => {
  it("is reported without quoting anything from it", async () => {
    const store = createOrderStore(root);
    writeFileSync(join(root, "orders.json"), '[{"email": jamie@example.com}]');
    // A page's thrown error is logged by Next.js with its message, stack and cause.
    const error: unknown = await store.getOrder("x").catch((thrown) => thrown);
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ name: "OrderFileError", code: "ORDER_FILE_CORRUPT" });
    expect(inspect(error, { depth: 5 })).not.toMatch(/jamie|example\.com/);
    await expect(store.listOrders()).rejects.toMatchObject({ code: "ORDER_FILE_CORRUPT" });
    await expect(store.createOrder(INPUT)).rejects.toMatchObject({ code: "ORDER_FILE_CORRUPT" });
    expect(readFileSync(join(root, "orders.json"), "utf8")).toBe('[{"email": jamie@example.com}]');
  });
});
