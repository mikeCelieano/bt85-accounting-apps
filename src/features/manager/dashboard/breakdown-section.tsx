"use client";

import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import type { CategoryKind, Dashboard, DateRange } from "@/lib/api";
import { buildTree, pathOf, resolvePath, viewPath, type Node } from "./breakdown";
import { DetailPanel } from "./detail-panel";
import { DonutCard } from "./donut-card";
import { drillQuery, parseDrill, useDrillState, type DrillState } from "./drill-state";

const KINDS: CategoryKind[] = ["inflow", "outflow"];
const CARD_PLACE: Record<CategoryKind, string> = { inflow: "lg:col-start-1 lg:row-start-1", outflow: "lg:col-start-2 lg:row-start-1" };
const PANEL_PLACE = "lg:col-span-2 lg:col-start-1 lg:row-start-2";

/**
 * "Rincian per kategori": a donut each for Pemasukan and Pengeluaran, and one detail panel for whatever was opened last.
 * The panel sits under the card it belongs to on a phone and across both cards from lg. Every step is a history entry.
 */
export function BreakdownSection({ dashboard, compare }: { dashboard: Dashboard; compare: DateRange | null }) {
  const introId = useId();
  const rows = useMemo(() => dashboard.breakdown ?? [], [dashboard.breakdown]);
  const trees = useMemo(() => ({ inflow: buildTree(rows, "inflow"), outflow: buildTree(rows, "outflow") }), [rows]);
  const [drill, go] = useDrillState();
  const [focusTick, setFocusTick] = useState(0);
  const inflowHeading = useRef<HTMLHeadingElement>(null);
  const outflowHeading = useRef<HTMLHeadingElement>(null);
  const headings = { inflow: inflowHeading, outflow: outflowHeading };

  const views = { inflow: viewPath(trees.inflow, drill.views.inflow), outflow: viewPath(trees.outflow, drill.views.outflow) };
  // A selection that has no data in this period stands for its nearest ancestor that has.
  const detail = (() => {
    if (!drill.detail) return null;
    const { kind, path } = drill.detail;
    const { node } = resolvePath(trees[kind], path);
    return node ? { kind, node } : null;
  })();

  // The address follows what is shown, so a reload or a copied link lands on the same view.
  const shown = drillQuery({ views, detail: detail ? { kind: detail.kind, path: pathOf(detail.node) } : null });
  const written = drillQuery(drill);
  useEffect(() => {
    if (shown !== written) go(parseDrill(new URLSearchParams(shown)), "replace");
  }, [shown, written, go]);

  function step(next: DrillState, takeFocus: boolean, returnTo?: CategoryKind) {
    go(next);
    if (takeFocus) setFocusTick((tick) => tick + 1);
    // A button that was just used may be gone after the step, so the focus goes to the card it was in.
    if (returnTo) requestAnimationFrame(() => headings[returnTo].current?.focus());
  }

  function open(kind: CategoryKind, node: Node) {
    const path = pathOf(node);
    step({ views: { ...views, [kind]: path }, detail: { kind, path } }, true);
  }

  function pick(kind: CategoryKind, node: Node) {
    step({ views, detail: { kind, path: pathOf(node) } }, true);
  }

  function up(kind: CategoryKind, depth: number) {
    const path = views[kind].slice(0, depth);
    const detailOfThis = drill.detail?.kind === kind;
    const next = path.length > 0 ? { kind, path } : detailOfThis ? null : drill.detail;
    step({ views: { ...views, [kind]: path }, detail: next }, false, kind);
  }

  function close(kind: CategoryKind) {
    step({ views, detail: null }, false, kind);
  }

  function selectedOn(kind: CategoryKind): string | null {
    if (!detail || detail.kind !== kind) return null;
    const path = pathOf(detail.node);
    const level = views[kind];
    return path.length === level.length + 1 && level.every((id, index) => id === path[index]) ? path[path.length - 1] : null;
  }

  return (
    <section aria-labelledby={introId} className="lg:col-span-2">
      <h2 id={introId} className="text-lg font-bold text-ink">
        Rincian per kategori
      </h2>
      <p className="mt-0.5 text-base text-ink-soft">Klik bagian donut atau nama kategori untuk melihat rinciannya.</p>
      <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {KINDS.map((kind) => (
          <Fragment key={kind}>
            <DonutCard
              kind={kind}
              tree={trees[kind]}
              path={views[kind]}
              selected={selectedOn(kind)}
              compared={compare !== null}
              onOpen={(node) => open(kind, node)}
              onPick={(node) => pick(kind, node)}
              onUp={(depth) => up(kind, depth)}
              headingRef={headings[kind]}
              className={CARD_PLACE[kind]}
            />
            {detail && detail.kind === kind && (
              <DetailPanel
                tree={trees[kind]}
                node={detail.node}
                period={dashboard.period}
                compare={compare}
                focusTick={focusTick}
                onClose={() => close(kind)}
                className={PANEL_PLACE}
              />
            )}
          </Fragment>
        ))}
      </div>
    </section>
  );
}
