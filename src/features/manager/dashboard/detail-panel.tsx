"use client";

import dynamic from "next/dynamic";
import { X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Button, cn, Skeleton } from "@/components/ui";
import type { CategoryKind, DateRange } from "@/lib/api";
import { formatDate, formatIDR } from "@/lib/format";
import { ErrorBanner } from "../ui";
import { BarList, ChartTable } from "./chart-card";
import { ChangeNote } from "./change";
import { crumbNames, nodeTakeaway, pathOf, shareLine, type Node, type Tree } from "./breakdown";
import { ChildrenTable } from "./children-table";
import { useFocus, type FocusRequest } from "./use-focus";
import { focusPoints } from "./trend";

const FocusBars = dynamic(() => import("./focus-bars"), { ssr: false, loading: () => <Skeleton className="h-[240px] w-full" /> });

const GRANULARITY_TITLE = { hari: "Tren harian", minggu: "Tren mingguan", bulan: "Tren bulanan" } as const;
const GRANULARITY_COLUMN = { hari: "Tanggal", minggu: "Minggu", bulan: "Bulan" } as const;

function Tile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-base text-ink-soft">{label}</dt>
      {children}
    </div>
  );
}

export function DetailPanel({
  tree,
  node,
  period,
  compare,
  focusTick,
  onClose,
  className,
}: {
  tree: Tree;
  node: Node;
  period: DateRange;
  /** The window the figures are set against; null when the period is not compared. */
  compare: DateRange | null;
  /** Goes up each time the person picks something, so the panel takes the view and the focus; a reload does not. */
  focusTick: number;
  onClose: () => void;
  className?: string;
}) {
  const kind: CategoryKind = tree.kind;
  const goodWhenUp = kind === "inflow";
  const compared = compare !== null;
  const headingId = useId();
  const tableId = useId();
  const [showTable, setShowTable] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  const compareFrom = compare?.from;
  const compareTo = compare?.to;
  const request: FocusRequest = useMemo(
    () => ({ from: period.from, to: period.to, compare: compareFrom && compareTo ? { from: compareFrom, to: compareTo } : null, kind, path: pathOf(node) }),
    [period.from, period.to, compareFrom, compareTo, kind, node],
  );
  const focus = useFocus(request);
  const shown = focus.data ?? focus.previous;
  const dimmed = focus.loading && shown !== null;

  useEffect(() => {
    const element = heading.current;
    if (focusTick === 0 || !element) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
    element.focus({ preventScroll: true });
  }, [focusTick]);

  const bars = useMemo(() => (shown ? focusPoints(shown.daily, period.from, period.to) : null), [shown, period.from, period.to]);
  const takeaway = nodeTakeaway(node, compared);
  const peak = bars?.points.reduce((top, point) => (point.amount > top.amount ? point : top), bars.points[0]);
  const total = shown ? shown.by_account.reduce((sum, account) => sum + account.amount, 0) : 0;

  return (
    <section aria-labelledby={headingId} className={cn("min-w-0 rounded-card border border-line bg-surface p-[16px]", className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <h3
          id={headingId}
          ref={heading}
          tabIndex={-1}
          className="min-w-0 shrink grow basis-32 scroll-mt-[calc(var(--shell-top,0px)+12px)] text-lg font-bold text-ink [overflow-wrap:anywhere] [text-wrap:balance]"
        >
          {crumbNames(kind, node).join(" › ")}
        </h3>
        <Button variant="secondary" size="sm" icon={X} onClick={onClose} className="shrink-0">
          Tutup
        </Button>
      </div>

      {takeaway && <p className="mt-2 text-base font-bold text-ink [text-wrap:pretty]">{takeaway}</p>}
      {shown?.largest ? (
        <p className={cn("mt-1 text-base text-ink", dimmed && "opacity-60")}>
          Transaksi terbesar: <span className="font-bold tabular-nums">{formatIDR(shown.largest.amount)}</span> pada {formatDate(shown.largest.entry_date)} ({shown.largest.account_name}).
        </p>
      ) : (
        focus.loading && !shown && <Skeleton className="mt-1 h-6 w-3/4" />
      )}

      <dl aria-label="Ringkasan pilihan" className="mt-3 grid grid-cols-1 gap-x-6 gap-y-3 border-y border-line py-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Total">
          <dd className="text-lg font-bold tabular-nums text-ink [overflow-wrap:anywhere]">{formatIDR(node.amount)}</dd>
          {compared && (
            <dd>
              <ChangeNote current={node.amount} previous={node.previousAmount} goodWhenUp={goodWhenUp} />
            </dd>
          )}
        </Tile>
        <Tile label="Bagian">
          <dd className="text-base font-bold text-ink [overflow-wrap:anywhere]">{shareLine(node, tree)}</dd>
        </Tile>
        <Tile label="Jumlah transaksi">
          <dd className="text-lg font-bold tabular-nums text-ink">{node.count}</dd>
          {compared && (
            <dd>
              <ChangeNote current={node.count} previous={node.previousCount} goodWhenUp={goodWhenUp} />
            </dd>
          )}
        </Tile>
        <Tile label="Rata-rata per transaksi">
          <dd className="text-lg font-bold tabular-nums text-ink [overflow-wrap:anywhere]">{node.count > 0 ? formatIDR(Math.round(node.amount / node.count)) : "–"}</dd>
        </Tile>
      </dl>

      <div className={cn("mt-4 flex flex-col gap-4", dimmed && "opacity-60")} aria-busy={focus.loading || undefined}>
        {focus.error ? (
          <ErrorBanner error={focus.error} onRetry={focus.reload} />
        ) : !shown || !bars ? (
          <Skeleton className="h-[280px] w-full" />
        ) : (
          <div>
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
              <h4 className="min-w-0 shrink grow basis-32 text-base font-bold text-ink">{GRANULARITY_TITLE[bars.granularity]}</h4>
              <Button variant="ghost" size="sm" aria-expanded={showTable} aria-controls={tableId} onClick={() => setShowTable((open) => !open)} className="-my-[6px] -mr-[10px] shrink-0">
                {showTable ? "Sembunyikan tabel" : "Lihat tabel"}
              </Button>
            </div>
            {peak && peak.amount > 0 ? (
              <p className="mb-2 text-base text-ink-soft">
                Paling besar: <span className="font-bold text-ink">{peak.title}</span> ({formatIDR(peak.amount)}).
              </p>
            ) : (
              <p className="mb-2 text-base text-ink-soft">Belum ada transaksi pada periode ini.</p>
            )}
            <FocusBars points={bars.points} label={`${GRANULARITY_TITLE[bars.granularity]} ${node.name}`} />
            {showTable && (
              <ChartTable
                id={tableId}
                caption={`${GRANULARITY_TITLE[bars.granularity]} ${node.name}`}
                columns={[{ header: GRANULARITY_COLUMN[bars.granularity] }, { header: "Nominal", numeric: true }, { header: "Transaksi", numeric: true }]}
                rows={bars.points.map((point) => [point.title, formatIDR(point.amount), point.count])}
              />
            )}
          </div>
        )}

        {shown && shown.by_account.length > 1 && (
          <div className="max-w-2xl">
            <h4 className="mb-2 text-base font-bold text-ink">Per kas</h4>
            <BarList items={shown.by_account.map((account) => ({ key: account.account_id, label: account.name, value: account.amount }))} total={total} totalLabel={node.name} />
          </div>
        )}
      </div>

      {node.children.length > 0 && (
        <div className="mt-4">
          <h4 className="mb-2 text-base font-bold text-ink">Isi</h4>
          <ChildrenTable node={node} goodWhenUp={goodWhenUp} compared={compared} />
        </div>
      )}
    </section>
  );
}
