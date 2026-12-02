"use client";

import { useId, useState, type ReactNode } from "react";
import { Button, cn } from "@/components/ui";
import { formatIDR } from "@/lib/format";
import { percent } from "../numbers";
import { Section } from "../ui";

export type TableColumn = { header: string; numeric?: boolean };

/** A titled block with a one-sentence takeaway, the visual, and the same numbers as an accessible table. */
export function ChartCard({
  title,
  takeaway,
  caption,
  columns,
  rows,
  wide = false,
  tall = false,
  children,
}: {
  title: string;
  takeaway: string;
  caption: string;
  columns: TableColumn[];
  rows: ReactNode[][];
  wide?: boolean;
  /** Spans two rows next to two shorter blocks on wide screens. */
  tall?: boolean;
  children: ReactNode;
}) {
  const [showTable, setShowTable] = useState(false);
  const tableId = useId();
  return (
    <Section
      title={title}
      className={cn(wide && "lg:col-span-2", tall && "lg:row-span-2")}
      actions={
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={showTable}
          aria-controls={tableId}
          onClick={() => setShowTable((open) => !open)}
          className="-my-[6px] -mr-[10px] shrink-0"
        >
          {showTable ? "Sembunyikan tabel" : "Lihat tabel"}
        </Button>
      }
    >
      <p className="mb-3 text-base font-bold text-ink">{takeaway}</p>
      {children}
      {showTable && (
        <div id={tableId} className="mt-2 overflow-x-auto">
          <table className="w-full border-collapse text-base">
            <caption className="sr-only">{caption}</caption>
            <thead>
              <tr>
                {columns.map((column) => (
                  <th
                    key={column.header}
                    scope="col"
                    className={`border-b border-edge px-2 py-2 font-bold text-ink ${column.numeric ? "text-right" : "text-left"}`}
                  >
                    {column.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index} className="border-b border-line">
                  {row.map((cell, cellIndex) => (
                    <td
                      key={cellIndex}
                      className={`px-2 py-2 text-ink ${columns[cellIndex].numeric ? "text-right font-bold tabular-nums" : "text-left"}`}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

export type BarItem = {
  key: string;
  label: string;
  value: number;
  /** A line under the previous one, with its share counted against a different total (a salesperson inside Sales TO). */
  nested?: { total: number; totalLabel: string };
};

/** Horizontal bars drawn with plain HTML: every value is printed beside its bar. */
export function BarList({
  items,
  total,
  totalLabel,
  showShare = true,
}: {
  items: BarItem[];
  total: number;
  totalLabel: string;
  showShare?: boolean;
}) {
  const max = Math.max(...items.map((item) => item.value), 1);
  return (
    <ul className="flex flex-col gap-3">
      {items.map((item) => {
        const base = item.nested ?? { total, totalLabel };
        const share = base.total > 0 ? item.value / base.total : 0;
        return (
          <li key={item.key} className={cn(item.nested && "-mt-1 pl-4")}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className={cn("min-w-0 text-base text-ink [overflow-wrap:anywhere]", item.nested ? "font-normal" : "font-bold")}>{item.label}</span>
              <span className="text-base font-bold tabular-nums text-ink">
                {formatIDR(item.value)}
                {showShare && <span className="font-normal text-ink-soft"> ({percent(share)}% dari {base.totalLabel})</span>}
              </span>
            </div>
            <div className={cn("mt-1 rounded-full bg-sunken", item.nested ? "h-2" : "h-3")} aria-hidden>
              <div className={cn("rounded-full bg-primary", item.nested ? "h-2" : "h-3")} style={{ width: `${Math.max((item.value / max) * 100, item.value > 0 ? 1.5 : 0)}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
