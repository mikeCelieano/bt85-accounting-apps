"use client";

import { useEffect, useRef } from "react";

/** Another device's changes are fetched when the app comes back into view, at most this often. */
export const REVALIDATE_AFTER_MS = 30_000;

const listeners = new Set<() => void>();
let freshAt = 0;
let detach: (() => void) | null = null;

function emit(): void {
  freshAt = Date.now();
  for (const listener of [...listeners]) listener();
}

function revalidateIfStale(): void {
  if (Date.now() - freshAt >= REVALIDATE_AFTER_MS) emit();
}

// One pair of listeners for the whole app, present only while something is subscribed.
function attach(): () => void {
  const onVisibility = () => {
    if (document.visibilityState === "visible" && navigator.onLine !== false) revalidateIfStale();
  };
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("online", revalidateIfStale);
  return () => {
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("online", revalidateIfStale);
  };
}

/** Called whenever the kas, category or staff lists may have changed, here or on another device. */
export function subscribeCatalogChanges(listener: () => void): () => void {
  listeners.add(listener);
  detach ??= attach();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      detach?.();
      detach = null;
    }
  };
}

/** A manager just saved, archived or deleted something in the lists: refresh at once, ignoring the throttle. */
export function notifyCatalogChanged(): void {
  emit();
}

export function markCatalogFresh(): void {
  freshAt = Date.now();
}

/** A failed fetch must not hold back the next attempt, for example when the connection returns. */
export function markCatalogStale(): void {
  freshAt = 0;
}

export function useCatalogChanges(onChange: () => void): void {
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });
  useEffect(() => subscribeCatalogChanges(() => latest.current()), []);
}
