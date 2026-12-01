"use client";

import { useSyncExternalStore } from "react";
import type { ReportKind } from "./model";

const KEY_PREFIX = "bt85.report-columns.";
const NONE: readonly string[] = [];

const hiddenByKind = new Map<ReportKind, readonly string[]>();
const listeners = new Set<() => void>();

function load(kind: ReportKind): readonly string[] {
  try {
    const raw = window.localStorage.getItem(KEY_PREFIX + kind);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(parsed)) return NONE;
    const ids = parsed.filter((id): id is string => typeof id === "string");
    return ids.length > 0 ? ids : NONE;
  } catch {
    return NONE;
  }
}

function read(kind: ReportKind): readonly string[] {
  let hidden = hiddenByKind.get(kind);
  if (!hidden) {
    hidden = load(kind);
    hiddenByKind.set(kind, hidden);
  }
  return hidden;
}

function write(kind: ReportKind, hidden: readonly string[]): void {
  hiddenByKind.set(kind, hidden.length > 0 ? hidden : NONE);
  try {
    if (hidden.length > 0) window.localStorage.setItem(KEY_PREFIX + kind, JSON.stringify(hidden));
    else window.localStorage.removeItem(KEY_PREFIX + kind);
  } catch {
    // The choice then lasts only until the page is closed.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || !event.key.startsWith(KEY_PREFIX)) return;
    hiddenByKind.clear();
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The columns this device chose to hide in one report, remembered between visits. */
export function useHiddenColumns(kind: ReportKind): [readonly string[], (hidden: readonly string[]) => void] {
  const hidden = useSyncExternalStore(
    subscribe,
    () => read(kind),
    () => NONE,
  );
  return [hidden, (next) => write(kind, next)];
}
