"use client";

import { CircleCheck, X } from "lucide-react";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "./button";

type ToastApi = {
  /** Shows a short success message that disappears by itself; a newer message replaces the one on screen. */
  success: (text: string) => void;
};

const ToastContext = createContext<ToastApi>({ success: () => undefined });

export function useToast(): ToastApi {
  return useContext(ToastContext);
}

const DISMISS_AFTER_MS = 3000;

// A touch screen keeps its last "hover" until the next tap, which would leave the toast on screen.
const canHover = () => window.matchMedia("(hover: hover)").matches;

type Shown = { id: number; text: string };

function ToastCard({ text, onClose }: { text: string; onClose: () => void }) {
  const [paused, setPaused] = useState(false);
  const close = useRef(onClose);

  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => close.current(), DISMISS_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [paused]);

  return (
    <div
      onMouseEnter={() => canHover() && setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="pointer-events-auto flex max-w-md items-center gap-2.5 rounded-card border border-masuk-edge bg-masuk-soft py-1.5 pl-3 pr-1.5 text-base text-ink shadow-raised"
    >
      <CircleCheck aria-hidden className="size-5 shrink-0 text-masuk" />
      <p className="min-w-0 flex-1 [overflow-wrap:anywhere]">{text}</p>
      <Button variant="ghost" size="sm" icon={X} aria-label="Tutup pemberitahuan" onClick={onClose} className="shrink-0">
        Tutup
      </Button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Shown | null>(null);
  const count = useRef(0);
  const api = useMemo<ToastApi>(
    () => ({
      success: (text) => {
        count.current += 1;
        setShown({ id: count.current, text });
      },
    }),
    [],
  );

  return (
    <ToastContext value={api}>
      {children}
      {/* Above the bottom action bar on a phone (--toast-lift) and in the corner on a desktop; it never takes space from the page. */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--toast-lift,0px)+env(safe-area-inset-bottom,0px)+1rem)] z-[70] flex justify-center px-4 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:justify-end sm:px-0"
      >
        {shown && <ToastCard key={shown.id} text={shown.text} onClose={() => setShown(null)} />}
      </div>
    </ToastContext>
  );
}
