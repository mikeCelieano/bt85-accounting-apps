"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { settleNavigation, useNavigationId } from "./nav-pending";

const SHOW_AFTER_MS = 120;
const GIVE_UP_AFTER_MS = 20_000;

/** A thin bar under the top bar while a page is loading, so a tap always visibly registers. */
export function NavProgress() {
  const navigation = useNavigationId();
  const location = `${usePathname()}?${useSearchParams().toString()}`;
  const lastLocation = useRef(location);
  const [shown, setShown] = useState(0);
  const bar = useRef<HTMLDivElement>(null);
  const visible = navigation !== 0 && shown === navigation;

  useEffect(() => {
    if (lastLocation.current === location) return;
    lastLocation.current = location;
    settleNavigation();
  }, [location]);

  useEffect(() => {
    if (navigation === 0) return;
    const show = setTimeout(() => setShown(navigation), SHOW_AFTER_MS);
    const giveUp = setTimeout(settleNavigation, GIVE_UP_AFTER_MS);
    return () => {
      clearTimeout(show);
      clearTimeout(giveUp);
    };
  }, [navigation]);

  useEffect(() => {
    const element = bar.current;
    if (!visible || !element || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const slide = element.animate([{ transform: "translateX(-100%)" }, { transform: "translateX(300%)" }], {
      duration: 1200,
      iterations: Infinity,
      easing: "ease-in-out",
    });
    return () => slide.cancel();
  }, [visible]);

  if (!visible) return null;
  return (
    <>
      <span role="status" className="sr-only">
        Memuat halaman…
      </span>
      <div aria-hidden className="pointer-events-none fixed inset-x-0 z-40 h-[3px] overflow-hidden bg-primary-soft" style={{ top: "var(--shell-top, 0px)" }}>
        <div ref={bar} className="h-full w-1/3 bg-primary motion-reduce:w-full" />
      </div>
    </>
  );
}
