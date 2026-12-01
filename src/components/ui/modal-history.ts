"use client";

import { useEffect, useRef } from "react";

const MARKER = "__modalLayer";

type Layer = { onBack: () => boolean | void };

const layers: Layer[] = [];
let listening = false;
let ignorePops = 0;
let pendingBack = 0;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function isOurs(state: unknown): boolean {
  return typeof state === "object" && state !== null && MARKER in state;
}

function push(): void {
  // A layer that closed and reopened within the same tick (Strict Mode, quick toggles) reuses its entry.
  if (pendingBack > 0) {
    pendingBack -= 1;
    return;
  }
  const state: Record<string, unknown> = { ...(history.state as Record<string, unknown> | null), [MARKER]: true };
  history.pushState(state, "");
}

function flushBack(): void {
  flushTimer = null;
  if (pendingBack === 0) return;
  const steps = pendingBack;
  pendingBack = 0;
  ignorePops += 1;
  history.go(-steps);
}

function handlePop(): void {
  if (ignorePops > 0) {
    ignorePops -= 1;
    return;
  }
  const top = layers[layers.length - 1];
  if (!top) return;
  // The browser already removed the entry. If the layer stays open (unsaved input asks first), put one back.
  const closed = top.onBack();
  if (closed === false) push();
  else layers.pop();
}

function ensureListener(): void {
  if (listening) return;
  window.addEventListener("popstate", handlePop);
  listening = true;
}

export type Leave = {
  /** True when the open layer's own history entry is still current, so the new page must replace it instead of stacking on top. */
  replace: boolean;
};

const POPSTATE_WAIT_MS = 400;

/**
 * Closes every open layer, then runs `action` so the new page does not land on top of a leftover layer entry.
 * With one layer the entry is simply replaced (`replace` is true): stepping back first would race the router's own
 * handling of that step and could drop the navigation. With several layers the entries are unwound first.
 */
export function closeLayersThen(action: (leave: Leave) => void): void {
  const count = layers.length;
  layers.length = 0;
  if (count === 0 || !isOurs(history.state)) {
    action({ replace: false });
    return;
  }
  if (count === 1) {
    action({ replace: true });
    return;
  }
  let ran = false;
  const run = () => {
    if (ran) return;
    ran = true;
    window.removeEventListener("popstate", run);
    clearTimeout(timer);
    action({ replace: false });
  };
  window.addEventListener("popstate", run);
  // If the step back never reports, the navigation must still happen.
  const timer = setTimeout(run, POPSTATE_WAIT_MS);
  history.go(-count);
}

/**
 * While `open`, the layer owns one history entry so the device Back button closes it instead of leaving the page.
 * `onBack` returns false when the layer stays open, so the entry is restored.
 */
export function useModalHistory(open: boolean, onBack: () => boolean | void): void {
  const latest = useRef(onBack);
  useEffect(() => {
    latest.current = onBack;
  });

  useEffect(() => {
    if (!open) return;
    const layer: Layer = { onBack: () => latest.current() };
    layers.push(layer);
    ensureListener();
    push();

    return () => {
      const index = layers.indexOf(layer);
      if (index === -1) return;
      layers.splice(index, 1);
      // Only unwind our own entry; if the page navigated meanwhile, history belongs to the router.
      if (!isOurs(history.state)) return;
      pendingBack += 1;
      flushTimer ??= setTimeout(flushBack, 0);
    };
  }, [open]);
}

let locks = 0;
let savedOverflow = "";

/** Stops the page behind a modal from scrolling; nested modals share one lock. */
export function useScrollLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    if (locks === 0) {
      savedOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    locks += 1;
    return () => {
      locks -= 1;
      if (locks === 0) document.body.style.overflow = savedOverflow;
    };
  }, [active]);
}
