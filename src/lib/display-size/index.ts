"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_DISPLAY_SIZE, DISPLAY_SIZES, DISPLAY_SIZE_KEY, type DisplaySize } from "./script";

export { DEFAULT_DISPLAY_SIZE, DISPLAY_SIZES, DISPLAY_SIZE_KEY, DISPLAY_SIZE_LABEL, type DisplaySize } from "./script";

let current: DisplaySize | null = null;
const listeners = new Set<() => void>();

function parse(value: unknown): DisplaySize {
  return DISPLAY_SIZES.find((size) => size === value) ?? DEFAULT_DISPLAY_SIZE;
}

function apply(size: DisplaySize): void {
  document.documentElement.dataset.size = size;
}

function read(): DisplaySize {
  if (current === null) {
    const applied = document.documentElement.dataset.size;
    if (applied !== undefined) {
      current = parse(applied);
    } else {
      try {
        current = parse(window.localStorage.getItem(DISPLAY_SIZE_KEY));
      } catch {
        current = DEFAULT_DISPLAY_SIZE;
      }
      apply(current);
    }
  }
  return current;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    // A null key means the whole storage was cleared in another tab.
    if (event.key !== null && event.key !== DISPLAY_SIZE_KEY) return;
    current = parse(event.key === null ? null : event.newValue);
    apply(current);
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The size chosen on this device; "sedang" until the page has hydrated. */
export function useDisplaySize(): DisplaySize {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_DISPLAY_SIZE);
}

export function setDisplaySize(size: DisplaySize): void {
  current = size;
  apply(size);
  try {
    window.localStorage.setItem(DISPLAY_SIZE_KEY, size);
  } catch {
    // Private mode or full storage: the choice then lasts until the page is closed.
  }
  listeners.forEach((listener) => listener());
}
