"use server";

/**
 * Server Actions of the demo admin sign-in. Both are public POST endpoints, so
 * their arguments are unknown data. Nothing here logs or returns what was typed.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { redirect } from "next/navigation";
import { createAdminSession, destroyAdminSession, getSessionSecret } from "@/lib/admin/session";
import { adminLoginThrottle } from "@/lib/admin/throttle";
import { adminLoginSchema } from "@/lib/validation";

const NOT_CONFIGURED = "Admin login is not configured.";
const MISSING_FIELDS = "Enter a username and password.";
const INVALID_CREDENTIALS = "Invalid username or password.";
const THROTTLED = "Too many failed sign-in attempts. Wait up to 15 minutes, then try again.";

/** Compares fixed-length digests, so the time taken says nothing about either string. */
function matches(given: string, expected: string, key: string): boolean {
  const digest = (text: string) => createHmac("sha256", key).update(text).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

export async function adminLoginAction(
  prevState: { error?: string } | undefined,
  formData: FormData,
): Promise<{ error?: string }> {
  // No fallbacks: with anything missing, nobody can sign in.
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  const secret = getSessionSecret();
  if (!username || !password || !secret) return { error: NOT_CONFIGURED };

  if (!(formData instanceof FormData)) return { error: MISSING_FIELDS };
  const parsed = adminLoginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: MISSING_FIELDS };

  // Nothing may be awaited between this check and recordFailure, or attempts
  // sent together would all pass the check before any of them was counted.
  if (adminLoginThrottle.isLocked()) return { error: THROTTLED };
  const usernameMatches = matches(parsed.data.username, username, secret);
  const passwordMatches = matches(parsed.data.password, password, secret);
  if (!usernameMatches || !passwordMatches) {
    adminLoginThrottle.recordFailure();
    return { error: INVALID_CREDENTIALS };
  }
  adminLoginThrottle.reset();

  await createAdminSession();
  redirect("/admin");
}

/**
 * Deliberately open to a request without a valid session: all it can do is
 * remove the caller's own cookie, which an expired one should be able to do.
 */
export async function adminLogoutAction(): Promise<never> {
  await destroyAdminSession();
  redirect("/admin/login");
}
