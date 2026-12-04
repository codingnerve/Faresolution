/**
 * The demo admin session: a cookie holding `<expiry in ms>.<HMAC-SHA256 of it>`.
 * Server only by construction (`node:crypto`, `next/headers`, `next/server`).
 *
 * It fails closed: without an `ADMIN_SESSION_SECRET` of at least 32 characters
 * nothing is signed and nothing verifies. The session is stateless, so logging
 * out only removes this browser's cookie; changing the secret ends every session.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { connection } from "next/server";

export const ADMIN_SESSION_COOKIE = "fr_admin_session";

const MIN_SECRET_LENGTH = 32;
const SESSION_LIFETIME_MS = 8 * 60 * 60 * 1000;
/** Exactly what `signSession` writes: a plain positive integer, a dot, 64 lower-case hex digits. */
const SESSION_VALUE = /^([1-9][0-9]{0,15})\.([0-9a-f]{64})$/;

/** The signing secret, or `null` when it is unset or too short to be used. */
export function getSessionSecret(): string | null {
  const secret = process.env.ADMIN_SESSION_SECRET;
  return secret !== undefined && secret.length >= MIN_SECRET_LENGTH ? secret : null;
}

function hmac(expiry: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(expiry).digest();
}

/** The cookie value for a session ending at `expiresAtMs`; empty (never valid) without a usable secret. */
export function signSession(expiresAtMs: number): string {
  const secret = getSessionSecret();
  if (!secret) return "";
  return `${expiresAtMs}.${hmac(String(expiresAtMs), secret).toString("hex")}`;
}

/** True only for an unexpired value that this server signed. Never throws. */
export function verifySessionValue(value: string | undefined): boolean {
  const secret = getSessionSecret();
  if (!secret || typeof value !== "string") return false;
  const match = SESSION_VALUE.exec(value);
  if (!match) return false;
  const [, expiry, signature] = match;
  const expiresAtMs = Number(expiry);
  if (!Number.isSafeInteger(expiresAtMs)) return false;
  // Both are 32 bytes: the pattern fixed the signature's length.
  if (!timingSafeEqual(Buffer.from(signature, "hex"), hmac(expiry, secret))) return false;
  return Date.now() < expiresAtMs;
}

/** Setting and deleting must agree on these, or the browser keeps the cookie. */
function cookieAttributes() {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/admin",
  } as const;
}

/** Starts an eight-hour session. Only callable from a Server Action or Route Handler. */
export async function createAdminSession(): Promise<void> {
  const expiresAtMs = Date.now() + SESSION_LIFETIME_MS;
  const value = signSession(expiresAtMs);
  if (!value) throw new Error("ADMIN_SESSION_SECRET is missing or too short.");
  (await cookies()).set(ADMIN_SESSION_COOKIE, value, { ...cookieAttributes(), expires: new Date(expiresAtMs) });
}

/** Whether this request carries a valid admin session. */
export async function isAdminAuthenticated(): Promise<boolean> {
  // The expiry check reads the clock. A runtime prefetch has cookies but must
  // not do that, and should not render admin pages: wait for the real request.
  await connection();
  return verifySessionValue((await cookies()).get(ADMIN_SESSION_COOKIE)?.value);
}

/** Ends this browser's session. Only callable from a Server Action or Route Handler. */
export async function destroyAdminSession(): Promise<void> {
  (await cookies()).delete({ name: ADMIN_SESSION_COOKIE, ...cookieAttributes() });
}
