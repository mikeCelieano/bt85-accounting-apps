"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/components/ui";
import { useTallestViewport } from "./viewport";

const MAX_SHARE_OF_VIEWPORT = 0.4;
const MIN_VIEWPORT_HEIGHT = 560;
const LAYOUT_TOLERANCE = 0.5;

type Props = {
  /** Shown above the controls only while the bar is stuck, so the page's own heading can scroll away. */
  summary: ReactNode;
  children: ReactNode;
  /** Height the stuck bar covers below the top bar (0 while it scrolls with the page), for headers that must stick under it. */
  onStuckHeight: (height: number) => void;
};

/**
 * Keeps its controls on screen while a long list scrolls underneath. It stays in normal flow when it would take more
 * than ~40% of the window (short screens, enlarged text), where a stuck bar would leave no room for the list.
 */
export function StickyToolbar({ summary, children, onStuckHeight }: Props) {
  const barRef = useRef<HTMLDivElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const [heights, setHeights] = useState({ bar: 0, summary: 0 });
  const [stuck, setStuck] = useState(false);
  const windowHeight = useTallestViewport();

  const stuckHeight = heights.bar + heights.summary;
  const enabled = heights.bar > 0 && windowHeight >= MIN_VIEWPORT_HEIGHT && stuckHeight <= windowHeight * MAX_SHARE_OF_VIEWPORT;
  const pinned = enabled && stuck;

  useEffect(() => {
    const bar = barRef.current;
    const summaryRow = summaryRef.current;
    if (!bar || !summaryRow) return;
    const measure = () => {
      const next = { bar: bar.offsetHeight, summary: summaryRow.offsetHeight };
      setHeights((current) => (current.bar === next.bar && current.summary === next.summary ? current : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    observer.observe(summaryRow);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const bar = barRef.current;
    if (!bar || !enabled) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const stickyTop = Number.parseFloat(getComputedStyle(bar).top) || 0;
      setStuck(bar.getBoundingClientRect().top <= stickyTop + LAYOUT_TOLERANCE);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [enabled]);

  useEffect(() => {
    onStuckHeight(enabled ? stuckHeight : 0);
    if (!enabled) return;
    // Scroll padding would make the page jump whenever focus enters the bar, whose controls cannot move.
    // Content below the bar stays clear of it through scroll-margin instead.
    const root = document.documentElement;
    root.style.scrollPaddingTop = "0px";
    return () => {
      root.style.removeProperty("scroll-padding-top");
    };
  }, [enabled, stuckHeight, onStuckHeight]);

  return (
    <div
      ref={barRef}
      data-sticky-bar
      style={enabled ? { top: `calc(var(--shell-top, 0px) + ${heights.summary}px)` } : undefined}
      className={cn(
        "relative z-20 -mx-[12px] -my-2 border-b border-transparent px-[12px] py-2",
        enabled && "sticky",
        pinned ? "border-line bg-surface shadow-card" : "pointer-events-none",
      )}
    >
      <div
        ref={summaryRef}
        aria-hidden
        className={cn(
          "absolute inset-x-0 bottom-full flex flex-wrap items-baseline gap-x-2 bg-surface px-[12px] py-1.5 text-base text-ink",
          !pinned && "invisible",
        )}
      >
        {summary}
      </div>
      <div className="pointer-events-auto">{children}</div>
    </div>
  );
}
