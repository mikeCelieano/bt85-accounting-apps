"use client";

import { useSyncExternalStore } from "react";

export type InstallPlatform = "ios" | "android" | "windows" | "other";
export type PromptResult = "accepted" | "dismissed" | "unavailable";

export type InstallState = {
  platform: InstallPlatform;
  /** Running as an installed app (home-screen icon, app window). */
  standalone: boolean;
  /** Installed on this device during this visit (the page itself is still a browser tab). */
  installed: boolean;
  /** The browser offered its own install prompt and it can be shown now. */
  canPrompt: boolean;
  /** iPhone and iPad only: the page is open in Safari itself, the one browser with the full steps. */
  inSafari: boolean;
  nudgeDismissed: boolean;
  prompt: () => Promise<PromptResult>;
};

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const NUDGE_KEY = "bt85.installNudgeDismissed";

const listeners = new Set<() => void>();
let deferred: InstallPromptEvent | null = null;
let installed = false;
let nudgeDismissedInMemory = false;
let snapshot: InstallState | null = null;

async function prompt(): Promise<PromptResult> {
  const event = deferred;
  if (!event) return "unavailable";
  // The browser lets one event show its prompt only once.
  deferred = null;
  refresh();
  try {
    await event.prompt();
    return (await event.userChoice).outcome;
  } catch {
    return "unavailable";
  }
}

const SERVER_STATE: InstallState = {
  platform: "other",
  standalone: false,
  installed: false,
  canPrompt: false,
  inSafari: true,
  nudgeDismissed: true,
  prompt,
};

function detectPlatform(): InstallPlatform {
  const ua = navigator.userAgent;
  // iPadOS 13 and later reports itself as a Mac but has a touch screen.
  if (/iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/.test(ua)) return "android";
  if (/Windows/.test(ua)) return "windows";
  return "other";
}

function detectStandalone(): boolean {
  const modes = ["standalone", "window-controls-overlay", "minimal-ui"];
  return (
    modes.some((mode) => window.matchMedia(`(display-mode: ${mode})`).matches) ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function readNudgeDismissed(): boolean {
  if (nudgeDismissedInMemory) return true;
  try {
    return window.localStorage.getItem(NUDGE_KEY) === "1";
  } catch {
    return false;
  }
}

function compute(): InstallState {
  return {
    platform: detectPlatform(),
    standalone: detectStandalone(),
    installed,
    canPrompt: deferred !== null,
    inSafari: !/CriOS|FxiOS|EdgiOS|OPiOS/.test(navigator.userAgent),
    nudgeDismissed: readNudgeDismissed(),
    prompt,
  };
}

function sameState(a: InstallState, b: InstallState): boolean {
  return (
    a.platform === b.platform &&
    a.standalone === b.standalone &&
    a.installed === b.installed &&
    a.canPrompt === b.canPrompt &&
    a.inSafari === b.inSafari &&
    a.nudgeDismissed === b.nudgeDismissed
  );
}

function refresh(): void {
  const next = compute();
  if (snapshot && sameState(snapshot, next)) return;
  snapshot = next;
  listeners.forEach((listener) => listener());
}

function getSnapshot(): InstallState {
  snapshot ??= compute();
  return snapshot;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Browsers fire this once, soon after load, so the listener must exist before any screen mounts.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    refresh();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    refresh();
  });
  window.matchMedia("(display-mode: standalone)").addEventListener("change", refresh);
}

export function dismissInstallNudge(): void {
  nudgeDismissedInMemory = true;
  try {
    window.localStorage.setItem(NUDGE_KEY, "1");
  } catch {
    // Without storage the nudge stays hidden for this visit only.
  }
  refresh();
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(subscribe, getSnapshot, () => SERVER_STATE);
}
