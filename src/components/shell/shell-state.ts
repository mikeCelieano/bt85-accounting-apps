"use client";

import { useEffect, useSyncExternalStore, type RefObject } from "react";

type ShellPrefs = {
  sidebarHidden: boolean;
  closedGroups: readonly string[];
};

const STORAGE_KEY = "bt85.shell";
const DEFAULTS: ShellPrefs = { sidebarHidden: false, closedGroups: [] };

export const SHOW_SIDEBAR_ID = "shell-show-sidebar";
export const HIDE_SIDEBAR_ID = "shell-hide-sidebar";

let current: ShellPrefs | null = null;
let focusAfterToggle: string | null = null;
const listeners = new Set<() => void>();

function load(): ShellPrefs {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return DEFAULTS;
    const { sidebarHidden, closedGroups } = parsed as Partial<Record<keyof ShellPrefs, unknown>>;
    return {
      sidebarHidden: sidebarHidden === true,
      closedGroups: Array.isArray(closedGroups) ? closedGroups.filter((id): id is string => typeof id === "string") : [],
    };
  } catch {
    return DEFAULTS;
  }
}

function read(): ShellPrefs {
  current ??= load();
  return current;
}

function write(next: ShellPrefs): void {
  current = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // The choice then lasts only until the page is closed.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY) return;
    current = load();
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useShellPrefs(): ShellPrefs {
  return useSyncExternalStore(subscribe, read, () => DEFAULTS);
}

export function isGroupOpen(id: string): boolean {
  return !read().closedGroups.includes(id);
}

export function setGroupOpen(id: string, open: boolean): void {
  const closed = read().closedGroups;
  if (open === !closed.includes(id)) return;
  write({ ...read(), closedGroups: open ? closed.filter((item) => item !== id) : [...closed, id] });
}

/** Hiding or showing removes the button that was pressed, so focus moves to its counterpart once the layout has changed. */
export function setSidebarHidden(hidden: boolean): void {
  focusAfterToggle = hidden ? SHOW_SIDEBAR_ID : HIDE_SIDEBAR_ID;
  write({ ...read(), sidebarHidden: hidden });
}

export function useRestoreFocusAfterToggle(sidebarHidden: boolean): void {
  useEffect(() => {
    if (!focusAfterToggle) return;
    document.getElementById(focusAfterToggle)?.focus();
    focusAfterToggle = null;
  }, [sidebarHidden]);
}

/** Publishes the height of the sticky top bar as `--shell-top`, 0px while the bar is not displayed. */
export function useShellTop(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty("--shell-top", `${Math.round(element.getBoundingClientRect().height)}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.setProperty("--shell-top", "0px");
    };
  }, [ref]);
}
