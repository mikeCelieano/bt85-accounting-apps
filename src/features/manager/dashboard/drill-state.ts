"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo } from "react";
import type { CategoryKind } from "@/lib/api";

export type Path = string[];
export type Selection = { kind: CategoryKind; path: Path };
export type DrillState = { views: Record<CategoryKind, Path>; detail: Selection | null };

export const EMPTY_DRILL: DrillState = { views: { inflow: [], outflow: [] }, detail: null };

const PARAM: Record<CategoryKind, string> = { inflow: "pemasukan", outflow: "pengeluaran" };
const KIND_OF = new Map<string, CategoryKind>([
  ["pemasukan", "inflow"],
  ["pengeluaran", "outflow"],
]);
const MAX_DEPTH = 3;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readPath(raw: string | null | undefined): Path {
  if (!raw) return [];
  const ids = raw.split(".");
  const valid = ids.findIndex((id) => !ID.test(id));
  return (valid === -1 ? ids : ids.slice(0, valid)).slice(0, MAX_DEPTH);
}

/** `?pemasukan=<kategori>.<rincian>&pengeluaran=<kategori>.<rincian>.<barang>&detail=pengeluaran:<kategori>.<rincian>` */
export function parseDrill(params: { get(name: string): string | null }): DrillState {
  const detailRaw = params.get("detail");
  const colon = detailRaw ? detailRaw.indexOf(":") : -1;
  const kind = colon > 0 ? KIND_OF.get(detailRaw!.slice(0, colon)) : undefined;
  const path = kind ? readPath(detailRaw!.slice(colon + 1)) : [];
  return {
    views: { inflow: readPath(params.get(PARAM.inflow)), outflow: readPath(params.get(PARAM.outflow)) },
    detail: kind && path.length > 0 ? { kind, path } : null,
  };
}

export function drillQuery(state: DrillState): string {
  const parts: string[] = [];
  for (const kind of ["inflow", "outflow"] as const) {
    if (state.views[kind].length > 0) parts.push(`${PARAM[kind]}=${state.views[kind].join(".")}`);
  }
  if (state.detail && state.detail.path.length > 0) parts.push(`detail=${PARAM[state.detail.kind]}:${state.detail.path.join(".")}`);
  return parts.join("&");
}

export const sameDrill = (a: DrillState, b: DrillState) => drillQuery(a) === drillQuery(b);

/** One history entry per step, so Back climbs one level. Next.js folds `history.pushState` into `useSearchParams`. */
export function useDrillState(): [DrillState, (next: DrillState, mode?: "push" | "replace") => void] {
  const params = useSearchParams();
  const pathname = usePathname();
  const state = useMemo(() => parseDrill(params), [params]);
  const go = useCallback(
    (next: DrillState, mode: "push" | "replace" = "push") => {
      const query = drillQuery(next);
      const url = query ? `${pathname}?${query}` : pathname;
      if (url === `${window.location.pathname}${window.location.search}`) return;
      if (mode === "replace") window.history.replaceState(null, "", url);
      else window.history.pushState(null, "", url);
    },
    [pathname],
  );
  return [state, go];
}

/** A period without entries has no donuts, so the drill ids left in the address are dropped. */
export function useClearDrill(active: boolean): void {
  const params = useSearchParams();
  const pathname = usePathname();
  const stale = active && drillQuery(parseDrill(params)) !== "";
  useEffect(() => {
    if (stale) window.history.replaceState(null, "", pathname);
  }, [stale, pathname]);
}
