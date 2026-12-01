"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ApiError, ApiResult } from "@/lib/api";

type ApiState<T> =
  | { status: "loading" }
  | { status: "error"; error: ApiError }
  | { status: "ready"; data: T };

/**
 * Loads data whenever `key` changes. After `reload()` the previous value stays in `data`
 * until the new one arrives, so lists do not blank out after an action.
 */
export function useApi<T>(load: () => Promise<ApiResult<T>>, key: string) {
  const [settled, setSettled] = useState<{ id: string; key: string; result: ApiResult<T> } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const loadRef = useRef(load);
  const id = `${key}#${attempt}`;

  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    let cancelled = false;
    loadRef.current().then((result) => {
      if (!cancelled) setSettled({ id, key, result });
    });
    return () => {
      cancelled = true;
    };
  }, [id, key]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  let state: ApiState<T> = { status: "loading" };
  if (settled?.id === id) {
    state = settled.result.ok
      ? { status: "ready", data: settled.result.data }
      : { status: "error", error: settled.result.error };
  }
  const data = settled?.key === key && settled.result.ok ? settled.result.data : undefined;
  return { state, data, reload };
}
