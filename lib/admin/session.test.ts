import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requireAdmin } from "./require-admin";
import {
  ADMIN_SESSION_COOKIE,
  createAdminSession,
  destroyAdminSession,
  getSessionSecret,
  isAdminAuthenticated,
  signSession,
  verifySessionValue,
} from "./session";

const jar = vi.hoisted(() => ({
  value: undefined as string | undefined,
  get: vi.fn(),
  set: vi.fn(),
  delete: vi.fn(),
}));

const request = vi.hoisted(() => ({ connection: vi.fn() }));

vi.mock("next/headers", () => ({ cookies: async () => jar }));
vi.mock("next/server", () => ({ connection: request.connection }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));

const SECRET = "test-secret-at-least-32-bytes-long";

/** A value signed outside the module, over exactly the given expiry text. */
function forge(expiry: string, key: string): string {
  return `${expiry}.${createHmac("sha256", key).update(expiry).digest("hex")}`;
}

beforeEach(() => {
  process.env.ADMIN_SESSION_SECRET = SECRET;
  jar.value = undefined;
  jar.get.mockReset().mockImplementation((name: string) =>
    name === ADMIN_SESSION_COOKIE && jar.value !== undefined ? { name, value: jar.value } : undefined,
  );
  jar.set.mockReset();
  jar.delete.mockReset();
  request.connection.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  delete process.env.ADMIN_SESSION_SECRET;
  vi.useRealTimers();
});

describe("admin session signing", () => {
  it("a freshly signed, unexpired value verifies", () => {
    expect(verifySessionValue(signSession(Date.now() + 60_000))).toBe(true);
  });
  it("an expired value does not verify", () => {
    expect(verifySessionValue(signSession(Date.now() - 1))).toBe(false);
  });
  it("a tampered value does not verify", () => {
    const value = signSession(Date.now() + 60_000);
    expect(verifySessionValue(value.slice(0, -1) + (value.endsWith("a") ? "b" : "a"))).toBe(false);
  });
  it("undefined/garbage input does not verify", () => {
    expect(verifySessionValue(undefined)).toBe(false);
    expect(verifySessionValue("not-a-valid-session-value")).toBe(false);
  });
  it("a value whose expiry was extended does not verify", () => {
    const expires = Date.now() + 60_000;
    const [, signature] = signSession(expires).split(".");
    expect(verifySessionValue(`${expires + 1}.${signature}`)).toBe(false);
  });
  it("a value signed with a different secret does not verify", () => {
    const forged = forge(String(Date.now() + 60_000), "another-secret-that-is-also-32-bytes");
    expect(verifySessionValue(forged)).toBe(false);
  });
});

describe("fail closed without a usable secret", () => {
  const unusable: [string, string | undefined][] = [
    ["unset", undefined],
    ["empty", ""],
    ["31 characters", "x".repeat(31)],
  ];

  it.each(unusable)("%s: nothing is signed and nothing verifies", (_label, secret) => {
    if (secret === undefined) delete process.env.ADMIN_SESSION_SECRET;
    else process.env.ADMIN_SESSION_SECRET = secret;
    const expiry = String(Date.now() + 60_000);
    expect(getSessionSecret()).toBeNull();
    expect(signSession(Number(expiry))).toBe("");
    expect(verifySessionValue("")).toBe(false);
    expect(verifySessionValue(forge(expiry, secret ?? ""))).toBe(false);
  });

  it("rejects a cookie HMAC'd with an empty key, whether or not a secret is set", () => {
    const forged = forge(String(Date.now() + 60_000), "");
    expect(verifySessionValue(forged)).toBe(false);
    delete process.env.ADMIN_SESSION_SECRET;
    expect(verifySessionValue(forged)).toBe(false);
  });

  it("accepts a secret of exactly 32 characters", () => {
    process.env.ADMIN_SESSION_SECRET = "y".repeat(32);
    expect(verifySessionValue(signSession(Date.now() + 60_000))).toBe(true);
  });

  it("creating a session without a usable secret throws and sets no cookie", async () => {
    delete process.env.ADMIN_SESSION_SECRET;
    await expect(createAdminSession()).rejects.toThrow();
    expect(jar.set).not.toHaveBeenCalled();
  });
});

describe("non-canonical values", () => {
  const future = () => String(Date.now() + 60_000);

  it("rejects extra or altered characters around a valid value", () => {
    const value = signSession(Date.now() + 60_000);
    const [expiry, signature] = value.split(".");
    const variants = [
      ` ${value}`,
      `${value} `,
      `${value}\n`,
      `${value}0`,
      `${value}00`,
      `${value}zz`,
      `${value}.`,
      `x.${value}`,
      `${expiry}..${signature}`,
      `${expiry}.${signature.toUpperCase()}`,
      `${expiry}.${signature.slice(0, -2)}`,
      `${expiry}.${"g".repeat(64)}`,
      `${expiry}.${signature.slice(0, 62)}zz`,
      `${expiry}.`,
      `.${signature}`,
      expiry,
      signature,
      ".",
      "",
    ];
    for (const variant of variants) expect(verifySessionValue(variant), JSON.stringify(variant)).toBe(false);
  });

  it("rejects a non-integer or oddly written expiry even when correctly signed", () => {
    const expiries = [
      `${future()}.5`,
      `0${future()}`,
      `+${future()}`,
      ` ${future()}`,
      "1e15",
      "0x7fffffffffff",
      "Infinity",
      "NaN",
      "-1",
      "99999999999999999999",
      "9007199254740993",
    ];
    for (const expiry of expiries) expect(verifySessionValue(forge(expiry, SECRET)), expiry).toBe(false);
  });

  it("never throws on input that is not a string", () => {
    for (const input of [null, 42, {}, [], true]) {
      expect(verifySessionValue(input as unknown as string)).toBe(false);
    }
    expect(verifySessionValue("1".repeat(100_000))).toBe(false);
  });
});

describe("session cookie", () => {
  it("is set for eight hours, httpOnly, lax and scoped to /admin", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-04T10:00:00Z") });
    await createAdminSession();
    expect(jar.set).toHaveBeenCalledTimes(1);
    const [name, value, options] = jar.set.mock.calls[0];
    expect(name).toBe("fr_admin_session");
    expect(verifySessionValue(value)).toBe(true);
    expect(options).toEqual({
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/admin",
      expires: new Date("2026-12-04T18:00:00Z"),
    });
    vi.setSystemTime(new Date("2026-12-04T17:59:59.999Z"));
    expect(verifySessionValue(value)).toBe(true);
    vi.setSystemTime(new Date("2026-12-04T18:00:00Z"));
    expect(verifySessionValue(value)).toBe(false);
  });

  it("is Secure in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await createAdminSession();
    expect(jar.set.mock.calls[0][2]).toMatchObject({ secure: true });
    vi.unstubAllEnvs();
  });

  it("is deleted on the same path it was set on", async () => {
    await destroyAdminSession();
    expect(jar.delete).toHaveBeenCalledWith({
      name: "fr_admin_session",
      path: "/admin",
      httpOnly: true,
      sameSite: "lax",
      secure: false,
    });
  });

  it("authenticates only a request carrying a valid cookie", async () => {
    expect(await isAdminAuthenticated()).toBe(false);
    jar.value = "tampered";
    expect(await isAdminAuthenticated()).toBe(false);
    jar.value = signSession(Date.now() + 60_000);
    expect(await isAdminAuthenticated()).toBe(true);
  });

  it("waits for a real request before checking expiry against the clock", async () => {
    // A runtime prerender can read cookies, but `Date.now()` there is an error:
    // `connection()` is what holds the check back until the request.
    jar.value = signSession(Date.now() + 60_000);
    let arrive = () => {};
    request.connection.mockReturnValue(new Promise<void>((resolve) => (arrive = resolve)));
    const clock = vi.spyOn(Date, "now");
    const result = isAdminAuthenticated();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(clock).not.toHaveBeenCalled();
    arrive();
    expect(await result).toBe(true);
    clock.mockRestore();
  });

  it("requireAdmin redirects to the login page unless the session is valid", async () => {
    await expect(requireAdmin()).rejects.toThrow("REDIRECT:/admin/login");
    jar.value = signSession(Date.now() + 60_000);
    await expect(requireAdmin()).resolves.toBeUndefined();
  });
});
