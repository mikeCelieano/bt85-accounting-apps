"use client";

import dynamic from "next/dynamic";
import { ChevronRight } from "lucide-react";
import { Fragment, useId, useState, type Ref } from "react";
import { Button, cn, Skeleton } from "@/components/ui";
import type { CategoryKind } from "@/lib/api";
import { formatIDR } from "@/lib/format";
import { ChartTable } from "./chart-card";
import {
  foldParts,
  KIND_EMPTY,
  KIND_LABEL,
  levelSentence,
  levelTakeaway,
  resolvePath,
  shareOf,
  shareText,
  changeFigure,
  type Node,
  type Tree,
} from "./breakdown";
import type { Slice } from "./donut";
import { REST_COLOR, slotColor } from "./palette";
import type { Path } from "./drill-state";

const DonutChart = dynamic(() => import("./donut"), {
  ssr: false,
  loading: () => <Skeleton className="size-[232px] rounded-full" />,
});

const REST_KEY = "__sisanya";

const FIGURE_WORD = { up: "naik ", down: "turun ", same: "", new: "", none: "" } as const;

function Row({
  node,
  color,
  total,
  active,
  selected,
  onOpen,
  onPick,
  onActive,
}: {
  node: Node;
  color: string;
  total: number;
  active: boolean;
  selected: boolean;
  onOpen: (node: Node) => void;
  onPick: (node: Node) => void;
  onActive: (key: string | null) => void;
}) {
  const drillable = node.children.length > 0;
  return (
    <button
      type="button"
      aria-current={selected ? "true" : undefined}
      onClick={() => (drillable ? onOpen(node) : onPick(node))}
      onPointerEnter={(event) => event.pointerType === "mouse" && onActive(node.id)}
      onPointerLeave={(event) => event.pointerType === "mouse" && onActive(null)}
      onFocus={() => onActive(node.id)}
      onBlur={() => onActive(null)}
      className={cn(
        "flex min-h-target w-full items-center gap-3 rounded-control px-2 py-1.5 text-left transition-colors hover:bg-sunken",
        active && "bg-sunken",
        selected && "bg-primary-soft hover:bg-primary-soft",
      )}
    >
      <span aria-hidden className="size-3 shrink-0 rounded-[2px]" style={{ backgroundColor: color }} />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-ink [overflow-wrap:anywhere]">
          <span className="sr-only">{drillable ? "Buka rincian " : "Pilih "}</span>
          {node.name}
        </span>
        <span className="block tabular-nums text-ink-soft [overflow-wrap:anywhere]">
          <span className="font-bold text-ink">{formatIDR(node.amount)}</span> · {shareText(node.amount, total)}
        </span>
      </span>
      {drillable && <ChevronRight aria-hidden className="size-5 shrink-0 text-ink-soft" />}
    </button>
  );
}

function Breadcrumb({ kind, nodes, onUp }: { kind: CategoryKind; nodes: Node[]; onUp: (depth: number) => void }) {
  const crumbs = [{ label: "Semua kategori", depth: 0 }, ...nodes.map((node, index) => ({ label: node.name, depth: index + 1 }))];
  return (
    <nav aria-label={`Posisi ${KIND_LABEL[kind]}`} className="mt-1">
      <ol className="flex flex-wrap items-center gap-x-1 text-base">
        {crumbs.map((crumb, index) => {
          const current = index === crumbs.length - 1;
          return (
            <Fragment key={crumb.depth}>
              {index > 0 && (
                <li aria-hidden className="text-ink-soft">
                  ›
                </li>
              )}
              <li className="min-w-0">
                {current ? (
                  <span aria-current="location" className="inline-flex min-h-target items-center px-1 font-bold text-ink [overflow-wrap:anywhere]">
                    {crumb.label}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onUp(crumb.depth)}
                    className="inline-flex min-h-target items-center rounded-control px-1 font-semibold text-primary underline-offset-2 hover:bg-primary-soft hover:underline"
                  >
                    {crumb.label}
                  </button>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}

export function DonutCard({
  kind,
  tree,
  path,
  selected,
  compared,
  onOpen,
  onPick,
  onUp,
  headingRef,
  className,
}: {
  kind: CategoryKind;
  tree: Tree;
  path: Path;
  selected: string | null;
  compared: boolean;
  onOpen: (node: Node) => void;
  onPick: (node: Node) => void;
  onUp: (depth: number) => void;
  headingRef: Ref<HTMLHeadingElement>;
  className?: string;
}) {
  const headingId = useId();
  const tableId = useId();
  const listId = useId();
  const [showTable, setShowTable] = useState(false);
  const [showRest, setShowRest] = useState(false);
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const trail: Node[] = [];
  let level = tree.roots;
  for (const id of path) {
    const next = level.find((node) => node.id === id);
    if (!next) break;
    trail.push(next);
    level = next.children;
  }
  const levelNode = resolvePath(tree, path).node;
  const parts = levelNode ? levelNode.children : tree.roots;
  const total = levelNode ? levelNode.amount : tree.amount;
  const levelName = levelNode ? levelNode.name : KIND_LABEL[kind];
  const fold = foldParts(parts);

  const slices: Slice[] = [
    ...fold.named.map(({ node, slot }) => ({ id: node.id, name: node.name, value: node.amount, color: slotColor(slot), share: shareOf(node.amount, total) })),
    ...(fold.rest.length > 0
      ? [{ id: REST_KEY, name: `Sisanya (${fold.rest.length})`, value: fold.restAmount, color: REST_COLOR, share: shareOf(fold.restAmount, total) }]
      : []),
  ];

  function chooseSlice(key: string) {
    if (key === REST_KEY) {
      setShowRest(true);
      return;
    }
    const node = parts.find((candidate) => candidate.id === key);
    if (!node) return;
    if (node.children.length > 0) onOpen(node);
    else onPick(node);
  }

  const row = (node: Node, color: string) => (
    <li key={node.id}>
      <Row node={node} color={color} total={total} active={activeKey === node.id} selected={selected === node.id} onOpen={onOpen} onPick={onPick} onActive={setActiveKey} />
    </li>
  );

  const tableRows = parts.map((node) => [
    node.name,
    formatIDR(node.amount),
    shareText(node.amount, total),
    ...(compared ? [formatIDR(node.previousAmount), changeText(node.amount, node.previousAmount)] : []),
  ]);

  return (
    <section aria-labelledby={headingId} className={cn("min-w-0 rounded-card border border-line bg-surface p-[16px]", className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <h3 id={headingId} ref={headingRef} tabIndex={-1} className="min-w-0 shrink grow basis-32 text-lg font-bold text-ink [text-wrap:balance]">
          {KIND_LABEL[kind]}
        </h3>
        {parts.length > 0 && (
          <Button variant="ghost" size="sm" aria-expanded={showTable} aria-controls={tableId} onClick={() => setShowTable((open) => !open)} className="-my-[6px] -mr-[10px] shrink-0">
            {showTable ? "Sembunyikan tabel" : "Lihat tabel"}
          </Button>
        )}
      </div>

      {trail.length > 0 && <Breadcrumb kind={kind} nodes={trail} onUp={onUp} />}

      <p className="mt-2 text-base text-ink-soft">Total {levelName}</p>
      <p className="text-2xl font-bold tabular-nums text-ink [overflow-wrap:anywhere]">{formatIDR(total)}</p>

      {parts.length === 0 ? (
        <p className="mt-3 text-base text-ink">{KIND_EMPTY[kind]}</p>
      ) : parts.length === 1 ? (
        <p className="mt-3 text-base font-bold text-ink">{levelSentence(kind, levelNode, parts[0])}</p>
      ) : (
        <>
          <p className="mt-1 text-base text-ink">{levelTakeaway(kind, levelNode, parts, total)}</p>
          <div className="mt-3 flex justify-center">
            <DonutChart slices={slices} activeKey={activeKey} onActive={setActiveKey} onSelect={chooseSlice} />
          </div>
        </>
      )}

      {parts.length > 0 && (
        <>
          <ul id={listId} aria-label={`${levelName}, dari terbesar`} className="mt-3 flex flex-col">
            {fold.named.map(({ node, slot }) => row(node, slotColor(slot)))}
            {fold.rest.length > 0 && (
              <li className="flex flex-col">
                <div className="flex min-h-target w-full items-center gap-3 px-2 py-1.5">
                  <span aria-hidden className="size-3 shrink-0 rounded-[2px]" style={{ backgroundColor: REST_COLOR }} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-ink">Sisanya ({fold.rest.length})</span>
                    <span className="block tabular-nums text-ink-soft [overflow-wrap:anywhere]">
                      <span className="font-bold text-ink">{formatIDR(fold.restAmount)}</span> · {shareText(fold.restAmount, total)}
                    </span>
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-expanded={showRest}
                  aria-controls={`${listId}-rest`}
                  onClick={() => setShowRest((open) => !open)}
                  className="mb-1 ml-5 self-start"
                >
                  {showRest ? `Sembunyikan (${fold.rest.length})` : `Lihat semua (${fold.rest.length})`}
                </Button>
                {showRest && (
                  <ul id={`${listId}-rest`} className="mb-1 flex flex-col">
                    {fold.rest.map((node) => row(node, REST_COLOR))}
                  </ul>
                )}
              </li>
            )}
          </ul>
          {showTable && (
            <ChartTable
              id={tableId}
              caption={compared ? `${levelName}: setiap bagian dengan periode sebelumnya` : `${levelName}: setiap bagian`}
              columns={[
                { header: "Nama" },
                { header: "Nominal", numeric: true },
                { header: "Bagian", numeric: true },
                ...(compared ? [{ header: "Periode sebelumnya", numeric: true }, { header: "Perubahan", numeric: true }] : []),
              ]}
              rows={tableRows}
            />
          )}
        </>
      )}
    </section>
  );
}

function changeText(current: number, previous: number): string {
  const figure = changeFigure(current, previous);
  return `${FIGURE_WORD[figure.direction]}${figure.text}`;
}
