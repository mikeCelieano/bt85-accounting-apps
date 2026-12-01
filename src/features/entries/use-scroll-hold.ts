"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

const MAX_BLANK_SHARE = 1;

/**
 * Keeps the scroll position when the list underneath turns out shorter after a month change, by leaving
 * blank space below it (at most one window) that disappears as soon as the person scrolls up.
 * A much shorter list lets the browser pull the page up instead of showing mostly blank space.
 */
export function useScrollHold<T extends HTMLElement>(settled: unknown) {
  const holderRef = useRef<T>(null);
  const savedY = useRef<number | null>(null);
  const held = useRef(0);

  const release = useCallback(() => {
    held.current = 0;
    holderRef.current?.style.removeProperty("padding-bottom");
  }, []);

  const remember = useCallback(() => {
    savedY.current = window.scrollY;
  }, []);

  useLayoutEffect(() => {
    const target = savedY.current;
    const holder = holderRef.current;
    if (target === null || !holder || settled === undefined) return;
    savedY.current = null;
    const naturalHeight = document.documentElement.scrollHeight - held.current;
    const missing = target + window.innerHeight - naturalHeight;
    if (missing <= 0 || missing > window.innerHeight * MAX_BLANK_SHARE) {
      release();
      return;
    }
    held.current = missing;
    holder.style.paddingBottom = `${missing}px`;
    // A page shorter than the window is padded by the window's minimum height first, so the first guess can fall short.
    const stillShort = target + window.innerHeight - document.documentElement.scrollHeight;
    if (stillShort > 0) {
      held.current += stillShort;
      holder.style.paddingBottom = `${held.current}px`;
    }
    window.scrollTo({ top: target, behavior: "instant" });
  }, [settled, release]);

  useEffect(() => {
    const onScroll = () => {
      if (held.current > 0 && window.scrollY + window.innerHeight <= document.documentElement.scrollHeight - held.current) release();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [release]);

  return { holderRef, remember };
}
