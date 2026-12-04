/**
 * Slows password guessing on the demo admin login. One bucket for everyone, held
 * in this process: per-address limits would need a client address, and the
 * headers that carry one can be forged. The price is that someone else's
 * failures can lock the real admin out. A lock never outlasts the window, since
 * refused attempts are not counted, but persistent guessing can bring it back.
 * A restart clears it, and each server process would count separately.
 */
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export interface LoginThrottle {
  /** True while further attempts must be refused. */
  isLocked(): boolean;
  recordFailure(): void;
  reset(): void;
}

export function createLoginThrottle(now: () => number = () => Date.now()): LoginThrottle {
  let failures: number[] = [];
  const isLocked = () => {
    const time = now();
    // A negative age means the clock was set back; dropping it keeps a lock from outlasting the window.
    failures = failures.filter((failedAt) => time >= failedAt && time - failedAt < LOGIN_WINDOW_MS);
    return failures.length >= LOGIN_MAX_FAILURES;
  };
  return {
    isLocked,
    recordFailure() {
      if (!isLocked()) failures.push(now());
    },
    reset() {
      failures = [];
    },
  };
}

// Kept on globalThis so that separately bundled copies of this module share one bucket.
const shared = globalThis as typeof globalThis & { __frAdminLoginThrottle?: LoginThrottle };

export const adminLoginThrottle: LoginThrottle = (shared.__frAdminLoginThrottle ??= createLoginThrottle());
