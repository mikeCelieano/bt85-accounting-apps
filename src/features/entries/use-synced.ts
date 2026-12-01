"use client";

import { useEffect, useRef } from "react";
import { subscribeSynced } from "@/features/offline/outbox";

export function useReloadOnSync(reload: () => void): void {
  const latest = useRef(reload);
  useEffect(() => {
    latest.current = reload;
  });
  useEffect(() => subscribeSynced(() => latest.current()), []);
}
