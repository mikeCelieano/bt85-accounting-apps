"use client";

import { getAccountBalances, getReferenceData, type AccountBalances, type ApiResult, type ReferenceData } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { useCatalogChanges } from "@/lib/catalog-sync";
import { useAsyncData, type AsyncData } from "./use-async";

const REFERENCE_PREFIX = "bt85.ref.";
const BALANCES_PREFIX = "bt85.balances.";
const RETRY_DELAY_MS = 600;

/** One quiet second try: a connection that dropped while idle fails the first request and works at once after. */
async function withRetry<T>(request: () => Promise<ApiResult<T>>): Promise<ApiResult<T>> {
  const first = await request();
  if (first.ok || first.error.key !== "network" || !navigator.onLine) return first;
  await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  return request();
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readJson<T>(key: string, valid: (value: unknown) => value is T): T | null {
  try {
    const raw = storage()?.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return valid(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

// Only one person's copy stays on the device, so a shared phone never keeps the previous user's lists.
function writeJson(prefix: string, userId: string, value: unknown): void {
  try {
    const store = storage();
    if (!store) return;
    for (let i = store.length - 1; i >= 0; i--) {
      const key = store.key(i);
      if (key?.startsWith(prefix) && key !== prefix + userId) store.removeItem(key);
    }
    store.setItem(prefix + userId, JSON.stringify(value));
  } catch {
    // A full or blocked store only means the next offline start has nothing to show.
  }
}

const isReference = (value: unknown): value is ReferenceData =>
  typeof value === "object" &&
  value !== null &&
  Array.isArray((value as ReferenceData).accounts) &&
  Array.isArray((value as ReferenceData).categories);

const isBalances = (value: unknown): value is AccountBalances =>
  typeof value === "object" && value !== null && Array.isArray((value as AccountBalances).accounts);

/** Forgets the saved kas, category and balance lists, for when the server side was wiped. */
export function clearReferenceCache(): void {
  const store = storage();
  if (!store) return;
  for (let i = store.length - 1; i >= 0; i--) {
    const key = store.key(i);
    if (key?.startsWith(REFERENCE_PREFIX) || key?.startsWith(BALANCES_PREFIX)) store.removeItem(key);
  }
}

export type Loaded<T> = { ok: true; data: T; stale: boolean } | { ok: false; message: string };

/** Online: the server's lists (kept for later). Offline: the last copy, flagged stale. */
async function loadReferenceData(userId: string): Promise<Loaded<ReferenceData>> {
  const result = await withRetry(getReferenceData);
  if (result.ok) {
    writeJson(REFERENCE_PREFIX, userId, result.data);
    return { ok: true, data: result.data, stale: false };
  }
  const cached = readJson(REFERENCE_PREFIX + userId, isReference);
  if (cached) return { ok: true, data: cached, stale: true };
  return {
    ok: false,
    message:
      result.error.key === "network"
        ? "Daftar kas dan kategori belum tersimpan di HP ini. Sambungkan internet sekali, lalu coba lagi."
        : result.error.message,
  };
}

export function useReferenceData(): AsyncData<Loaded<ReferenceData>> {
  const { user_id: userId } = useMe();
  const lists = useAsyncData(userId, () => loadReferenceData(userId));
  useCatalogChanges(lists.reload);
  return lists;
}

/** Balances are the one number shown offline; they carry the time they were read. */
export async function loadBalances(userId: string): Promise<Loaded<AccountBalances>> {
  const result = await withRetry(getAccountBalances);
  if (result.ok) {
    writeJson(BALANCES_PREFIX, userId, result.data);
    return { ok: true, data: result.data, stale: false };
  }
  const cached = readJson(BALANCES_PREFIX + userId, isBalances);
  if (cached) return { ok: true, data: cached, stale: true };
  return { ok: false, message: result.error.message };
}
