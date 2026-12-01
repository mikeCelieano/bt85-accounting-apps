"use client";

import { useSyncExternalStore } from "react";

/** Same breakpoint as Tailwind's `md`: below it the kas page uses its phone layout. */
const PHONE_QUERY = "(max-width: 767.98px)";

const TEXT_FIELD =
  "input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=file]), textarea, [contenteditable='true']";

const heightListeners = new Set<() => void>();
const keyboardListeners = new Set<() => void>();
let tallest = 0;
let widthSeen = 0;
let keyboardOpen = false;
let subscribers = 0;

function typing(): boolean {
  const field = document.activeElement;
  return field instanceof HTMLElement && field.matches(TEXT_FIELD);
}

function refresh(): void {
  const isTyping = typing();
  const nextTallest = window.innerWidth !== widthSeen || !isTyping ? window.innerHeight : Math.max(tallest, window.innerHeight);
  widthSeen = window.innerWidth;
  if (nextTallest !== tallest) {
    tallest = nextTallest;
    heightListeners.forEach((listener) => listener());
  }
  const visible = window.visualViewport?.height ?? window.innerHeight;
  const nextKeyboard = isTyping && visible < tallest * 0.8;
  if (nextKeyboard !== keyboardOpen) {
    keyboardOpen = nextKeyboard;
    keyboardListeners.forEach((listener) => listener());
  }
}

function start(): void {
  if (subscribers++ > 0) return;
  refresh();
  window.addEventListener("resize", refresh);
  window.visualViewport?.addEventListener("resize", refresh);
  document.addEventListener("focusin", refresh);
  document.addEventListener("focusout", refresh);
}

function stop(): void {
  if (--subscribers > 0) return;
  window.removeEventListener("resize", refresh);
  window.visualViewport?.removeEventListener("resize", refresh);
  document.removeEventListener("focusin", refresh);
  document.removeEventListener("focusout", refresh);
}

function subscribeTo(listeners: Set<() => void>) {
  return (listener: () => void) => {
    start();
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      stop();
    };
  };
}

const subscribeHeight = subscribeTo(heightListeners);
const subscribeKeyboard = subscribeTo(keyboardListeners);

/**
 * The tallest the window has been at this width: an on-screen keyboard shrinks it while someone types,
 * and that must not count as a short screen.
 */
export function useTallestViewport(): number {
  return useSyncExternalStore(subscribeHeight, () => tallest, () => 0);
}

/** True while a text field has focus and the visible area is much shorter than usual. */
export function useKeyboardOpen(): boolean {
  return useSyncExternalStore(subscribeKeyboard, () => keyboardOpen, () => false);
}

export function usePhoneLayout(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia(PHONE_QUERY);
      list.addEventListener("change", notify);
      return () => list.removeEventListener("change", notify);
    },
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}
