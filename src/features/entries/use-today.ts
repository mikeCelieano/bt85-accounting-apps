"use client";

import { useEffect, useState } from "react";
import { todayWIB } from "@/lib/format";

/** Today in WIB, kept current for an app that stays open past midnight. */
export function useToday(): string {
  const [today, setToday] = useState(() => todayWIB());
  useEffect(() => {
    const refresh = () => setToday(todayWIB());
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return today;
}
