/**
 * Client-side shopping cart: a list of `CartEntry` kept in localStorage, or in
 * memory for this page session when storage is missing, blocked, full or
 * holding corrupt data. Mirrors `lib/storage.ts`'s never-throws fallback
 * machinery (`readList`/`writeList`/`subscribeList`/`getListSnapshot`), built
 * directly on its exported `readJson`/`writeJson` instead of generalizing it,
 * since the cart holds one list of objects, not a flat string list.
 */
import { useSyncExternalStore } from "react";
import { MAX_ITEM_QUANTITY } from "@/lib/orders/pricing";
import { readJson, writeJson } from "@/lib/storage";
import type { CartEntry } from "./types";

export const CART_STORAGE_KEY = "faresolution:cart";

function isCartEntry(value: unknown): value is CartEntry {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.slug === "string" && typeof v.quantity === "number" && Number.isFinite(v.quantity);
}

function isCartEntryArray(value: unknown): value is CartEntry[] {
  return Array.isArray(value) && value.every(isCartEntry);
}

function clampQuantity(quantity: number): number {
  return Math.min(MAX_ITEM_QUANTITY, Math.max(1, Math.trunc(quantity)));
}

// --- Storage with in-memory fallback -------------------------------------------

/** The cart that could not be persisted; it wins over storage until a write succeeds. */
let memory: readonly CartEntry[] | null = null;

/** The cart stored under CART_STORAGE_KEY: `[]` when nothing valid is stored. Returns a fresh copy. */
export function readCart(): CartEntry[] {
  if (memory !== null) return memory.map((entry) => ({ ...entry }));
  const value = readJson(CART_STORAGE_KEY);
  return isCartEntryArray(value) ? value.map((entry) => ({ ...entry })) : [];
}

/**
 * Stores `cart` and notifies subscribers. Never throws: when storage fails the
 * cart is kept in memory and `readCart` returns it.
 */
function writeCart(cart: readonly CartEntry[]): void {
  const copy = Object.freeze(cart.map((entry) => Object.freeze({ slug: entry.slug, quantity: entry.quantity })));
  const persisted = writeJson(CART_STORAGE_KEY, copy);
  memory = persisted ? null : copy;
  notify();
}

// --- Mutations -------------------------------------------------------------------

/** Adds `quantity` (default 1) of `slug`, merging with an existing line, clamped to MAX_ITEM_QUANTITY. */
export function addToCart(slug: string, quantity: number = 1): void {
  const cart = readCart();
  const index = cart.findIndex((entry) => entry.slug === slug);
  if (index === -1) {
    writeCart([...cart, { slug, quantity: clampQuantity(quantity) }]);
    return;
  }
  writeCart(
    cart.map((entry, i) => (i === index ? { ...entry, quantity: clampQuantity(entry.quantity + quantity) } : entry)),
  );
}

/** Sets the line's quantity, clamped to MAX_ITEM_QUANTITY; removes the line when `quantity <= 0`. */
export function setCartQuantity(slug: string, quantity: number): void {
  const cart = readCart();
  if (quantity <= 0) {
    writeCart(cart.filter((entry) => entry.slug !== slug));
    return;
  }
  const clamped = clampQuantity(quantity);
  const index = cart.findIndex((entry) => entry.slug === slug);
  if (index === -1) {
    writeCart([...cart, { slug, quantity: clamped }]);
    return;
  }
  writeCart(cart.map((entry, i) => (i === index ? { ...entry, quantity: clamped } : entry)));
}

export function removeFromCart(slug: string): void {
  writeCart(readCart().filter((entry) => entry.slug !== slug));
}

export function clearCart(): void {
  writeCart([]);
}

// --- External store for useSyncExternalStore -------------------------------------

const listeners = new Set<() => void>();
const EMPTY: readonly CartEntry[] = Object.freeze([]);

function notify(): void {
  listeners.forEach((listener) => listener());
}

/** Changes made in other tabs arrive as `storage` events (`key: null` = cleared). */
function onStorage(event: Event): void {
  const key = (event as StorageEvent).key;
  if (key === null || key === CART_STORAGE_KEY) notify();
}

function storageEventTarget(): EventTarget | null {
  try {
    const target = (globalThis as { window?: EventTarget }).window;
    return target && typeof target.addEventListener === "function" ? target : null;
  } catch {
    return null;
  }
}

let listening = false;

function updateStorageListener(): void {
  const wanted = listeners.size > 0;
  if (wanted === listening) return;
  const target = storageEventTarget();
  if (!target) return;
  if (wanted) target.addEventListener("storage", onStorage);
  else target.removeEventListener("storage", onStorage);
  listening = wanted;
}

function subscribeCart(listener: () => void): () => void {
  listeners.add(listener);
  updateStorageListener();
  return () => {
    listeners.delete(listener);
    updateStorageListener();
  };
}

let snapshot: { source: string; cart: readonly CartEntry[] } | null = null;

function currentSource(): string {
  return memory !== null ? `memory:${JSON.stringify(memory)}` : `storage:${JSON.stringify(readJson(CART_STORAGE_KEY))}`;
}

/**
 * The current cart as a frozen array that stays the same object until the
 * stored value changes, as `useSyncExternalStore` requires.
 */
function getCartSnapshot(): readonly CartEntry[] {
  const source = currentSource();
  if (snapshot && snapshot.source === source) return snapshot.cart;
  const cart = Object.freeze(readCart());
  snapshot = { source, cart };
  return cart;
}

/** Nothing is stored on the server, so it and the first client render agree. */
function getServerCartSnapshot(): readonly CartEntry[] {
  return EMPTY;
}

/**
 * The cart kept in localStorage (or memory when storage fails). Renders `[]`
 * on the server and during hydration, then the stored value.
 */
export function useCartEntries(): readonly CartEntry[] {
  return useSyncExternalStore(subscribeCart, getCartSnapshot, getServerCartSnapshot);
}
