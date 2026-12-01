"use client";

import { useSyncExternalStore } from "react";

let current = 0;
let counter = 0;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

/** A page change has been asked for and the new page is not on screen yet. */
export function startNavigation(): void {
  if (current !== 0) return;
  counter += 1;
  current = counter;
  notify();
}

export function settleNavigation(): void {
  if (current === 0) return;
  current = 0;
  notify();
}

/** Identifies the page change in progress, 0 when none is. */
export function useNavigationId(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
    () => 0,
  );
}
