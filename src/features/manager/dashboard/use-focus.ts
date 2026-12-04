"use client";

import { useCallback, useEffect, useState } from "react";
import { getDashboardFocus, type ApiError, type CategoryKind, type DashboardFocus, type DateRange } from "@/lib/api";
import type { Path } from "./drill-state";

export type FocusRequest = { from: string; to: string; compare: DateRange | null; kind: CategoryKind; path: Path };

const keyOf = (request: FocusRequest) => [request.from, request.to, request.compare?.from ?? "", request.compare?.to ?? "", request.kind, ...request.path].join("|");

export type FocusState = {
  data: DashboardFocus | null;
  previous: DashboardFocus | null;
  loading: boolean;
  error: ApiError | null;
  reload: () => void;
};

/** Asked for only when a selection is opened, then cached per period and selection. */
export function useFocus(request: FocusRequest | null): FocusState {
  const [cache, setCache] = useState<ReadonlyMap<string, DashboardFocus>>(() => new Map());
  const [previous, setPrevious] = useState<DashboardFocus | null>(null);
  const [failure, setFailure] = useState<{ key: string; error: ApiError } | null>(null);
  const [attempt, setAttempt] = useState(0);

  const key = request ? keyOf(request) : "";
  const cached = key ? cache.get(key) : undefined;
  const from = request?.from ?? "";
  const to = request?.to ?? "";
  const compareFrom = request?.compare?.from;
  const compareTo = request?.compare?.to;
  const kind = request?.kind;
  const [categoryId, subcategoryId, itemId] = request?.path ?? [];

  useEffect(() => {
    if (!key || !kind || cached) return;
    let cancelled = false;
    const compare = compareFrom && compareTo ? { from: compareFrom, to: compareTo } : null;
    getDashboardFocus(from, to, { kind, categoryId, subcategoryId, itemId }, compare).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setCache((current) => new Map(current).set(key, result.data));
        setPrevious(result.data);
        setFailure(null);
      } else {
        setFailure({ key, error: result.error });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [key, attempt, cached, from, to, compareFrom, compareTo, kind, categoryId, subcategoryId, itemId]);

  const reload = useCallback(() => {
    setFailure(null);
    setAttempt((count) => count + 1);
  }, []);

  const error = failure?.key === key ? failure.error : null;
  return { data: cached ?? null, previous, loading: Boolean(key) && !cached && !error, error, reload };
}
