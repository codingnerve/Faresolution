import { describe, expect, it } from "vitest";
import { createLoginThrottle, LOGIN_MAX_FAILURES, LOGIN_WINDOW_MS } from "./throttle";

const MINUTE = 60_000;

function setup() {
  const clock = { now: 1_000_000_000 };
  return { clock, throttle: createLoginThrottle(() => clock.now) };
}

function fail(throttle: ReturnType<typeof createLoginThrottle>, times: number) {
  for (let i = 0; i < times; i += 1) throttle.recordFailure();
}

describe("login throttle", () => {
  it("allows five failures in fifteen minutes", () => {
    expect(LOGIN_MAX_FAILURES).toBe(5);
    expect(LOGIN_WINDOW_MS).toBe(15 * MINUTE);
  });

  it("locks on the fifth failure, not before", () => {
    const { throttle } = setup();
    fail(throttle, 4);
    expect(throttle.isLocked()).toBe(false);
    fail(throttle, 1);
    expect(throttle.isLocked()).toBe(true);
  });

  it("unlocks once the window has passed", () => {
    const { clock, throttle } = setup();
    fail(throttle, 5);
    clock.now += LOGIN_WINDOW_MS - 1;
    expect(throttle.isLocked()).toBe(true);
    clock.now += 1;
    expect(throttle.isLocked()).toBe(false);
  });

  it("is not extended by attempts made while locked", () => {
    const { clock, throttle } = setup();
    fail(throttle, 5);
    for (let minute = 1; minute < 15; minute += 1) {
      clock.now += MINUTE;
      fail(throttle, 10);
      expect(throttle.isLocked()).toBe(true);
    }
    clock.now += MINUTE;
    expect(throttle.isLocked()).toBe(false);
  });

  it("slides: only failures inside the last window count", () => {
    const { clock, throttle } = setup();
    fail(throttle, 1);
    clock.now += 10 * MINUTE;
    fail(throttle, 4);
    expect(throttle.isLocked()).toBe(true);
    clock.now += 5 * MINUTE;
    // The first failure has aged out, which frees exactly one attempt.
    expect(throttle.isLocked()).toBe(false);
    fail(throttle, 1);
    expect(throttle.isLocked()).toBe(true);
  });

  it("does not stay locked longer than the window if the clock is set back", () => {
    const { clock, throttle } = setup();
    fail(throttle, 5);
    clock.now -= 60 * MINUTE;
    expect(throttle.isLocked()).toBe(false);
  });

  it("reset clears the failures", () => {
    const { throttle } = setup();
    fail(throttle, 5);
    throttle.reset();
    expect(throttle.isLocked()).toBe(false);
  });
});
