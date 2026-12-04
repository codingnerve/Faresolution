import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adminLoginAction, adminLogoutAction } from "./actions";
import { ADMIN_SESSION_COOKIE, verifySessionValue } from "./session";
import { adminLoginThrottle, LOGIN_WINDOW_MS } from "./throttle";

const jar = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), delete: vi.fn() }));

vi.mock("next/headers", () => ({ cookies: async () => jar }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));

const USERNAME = "test-operator";
const PASSWORD = "throwaway-test-password";
const NOT_CONFIGURED = { error: "Admin login is not configured." };
const INVALID = { error: "Invalid username or password." };
const MISSING = { error: "Enter a username and password." };
const LOCKED = { error: "Too many failed sign-in attempts. Wait up to 15 minutes, then try again." };

function form(username: string, password: string): FormData {
  const data = new FormData();
  data.set("username", username);
  data.set("password", password);
  return data;
}

const login = (username = USERNAME, password = PASSWORD) => adminLoginAction(undefined, form(username, password));

beforeEach(() => {
  process.env.ADMIN_USERNAME = USERNAME;
  process.env.ADMIN_PASSWORD = PASSWORD;
  process.env.ADMIN_SESSION_SECRET = "test-secret-at-least-32-bytes-long";
  adminLoginThrottle.reset();
  jar.get.mockReset();
  jar.set.mockReset();
  jar.delete.mockReset();
});
afterEach(() => {
  delete process.env.ADMIN_USERNAME;
  delete process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_SESSION_SECRET;
  vi.useRealTimers();
});

describe("adminLoginAction", () => {
  it("signs in with the configured credentials and goes to /admin", async () => {
    await expect(login()).rejects.toThrow(/^REDIRECT:\/admin$/);
    expect(jar.set).toHaveBeenCalledTimes(1);
    const [name, value] = jar.set.mock.calls[0];
    expect(name).toBe(ADMIN_SESSION_COOKIE);
    expect(verifySessionValue(value)).toBe(true);
  });

  it("trims the username but not the password", async () => {
    await expect(login(`  ${USERNAME}  `)).rejects.toThrow("REDIRECT:/admin");
    expect(await login(USERNAME, ` ${PASSWORD}`)).toEqual(INVALID);
  });

  it.each([
    ["wrong password", USERNAME, "not-the-password"],
    ["wrong username", "someone-else", PASSWORD],
    ["both wrong", "someone-else", "x"],
    ["password prefix", USERNAME, PASSWORD.slice(0, -1)],
    ["password with extra", USERNAME, `${PASSWORD}x`],
    ["swapped", PASSWORD, USERNAME],
  ])("refuses a %s without setting a cookie", async (_label, username, password) => {
    expect(await login(username, password)).toEqual(INVALID);
    expect(jar.set).not.toHaveBeenCalled();
  });

  it("asks for both fields when one is missing", async () => {
    expect(await login("", PASSWORD)).toEqual(MISSING);
    expect(await login(USERNAME, "")).toEqual(MISSING);
    expect(await adminLoginAction(undefined, new FormData())).toEqual(MISSING);
  });

  it("refuses an argument that is not form data", async () => {
    for (const input of [undefined, null, "admin", { username: USERNAME, password: PASSWORD }]) {
      expect(await adminLoginAction(undefined, input as unknown as FormData)).toEqual(MISSING);
    }
    expect(jar.set).not.toHaveBeenCalled();
  });

  it.each([
    ["ADMIN_USERNAME", undefined],
    ["ADMIN_USERNAME", ""],
    ["ADMIN_PASSWORD", undefined],
    ["ADMIN_PASSWORD", ""],
    ["ADMIN_SESSION_SECRET", undefined],
    ["ADMIN_SESSION_SECRET", ""],
    ["ADMIN_SESSION_SECRET", "x".repeat(31)],
  ])("fails closed when %s is %j", async (variable, value) => {
    if (value === undefined) delete process.env[variable];
    else process.env[variable] = value;
    expect(await login()).toEqual(NOT_CONFIGURED);
    expect(await login(USERNAME, "")).toEqual(NOT_CONFIGURED);
    expect(jar.set).not.toHaveBeenCalled();
  });

  it("has no default credentials", async () => {
    delete process.env.ADMIN_USERNAME;
    delete process.env.ADMIN_PASSWORD;
    expect(await login("admin", "admin")).toEqual(NOT_CONFIGURED);
  });

  it("never writes the submitted password to the console", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
    await login(USERNAME, "a-secret-guess");
    await expect(login()).rejects.toThrow();
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
  });
});

describe("adminLoginAction throttle", () => {
  it("refuses even the right password after five failures, until the window passes", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-04T10:00:00Z") });
    for (let i = 0; i < 5; i += 1) expect(await login(USERNAME, "wrong")).toEqual(INVALID);
    expect(await login(USERNAME, "wrong")).toEqual(LOCKED);
    expect(await login()).toEqual(LOCKED);
    expect(jar.set).not.toHaveBeenCalled();
    vi.advanceTimersByTime(LOGIN_WINDOW_MS);
    await expect(login()).rejects.toThrow("REDIRECT:/admin");
  });

  it("holds against attempts sent all at once", async () => {
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => login(USERNAME, `guess-${i}`)));
    expect(results.filter((result) => result.error === INVALID.error)).toHaveLength(5);
    expect(results.filter((result) => result.error === LOCKED.error)).toHaveLength(15);
  });

  it("does not count incomplete forms", async () => {
    for (let i = 0; i < 10; i += 1) await login(USERNAME, "");
    await expect(login()).rejects.toThrow("REDIRECT:/admin");
  });

  it("starts again after a successful sign-in", async () => {
    for (let i = 0; i < 4; i += 1) await login(USERNAME, "wrong");
    await expect(login()).rejects.toThrow("REDIRECT:/admin");
    for (let i = 0; i < 4; i += 1) expect(await login(USERNAME, "wrong")).toEqual(INVALID);
  });
});

describe("adminLogoutAction", () => {
  it("deletes the session cookie and goes to the login page", async () => {
    await expect(adminLogoutAction()).rejects.toThrow("REDIRECT:/admin/login");
    expect(jar.delete).toHaveBeenCalledWith(expect.objectContaining({ name: ADMIN_SESSION_COOKIE, path: "/admin" }));
  });
});
