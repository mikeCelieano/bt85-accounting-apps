"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/components/ui";
import { figureText, tableLabel, type ReportColumn, type ReportKind, type ReportLine } from "./model";

type Props = {
  caption: string;
  kind: ReportKind;
  /** The columns to show; the first one holds the period. */
  columns: ReportColumn[];
  periods: ReportLine[];
  total: ReportLine | undefined;
};

type Fit = { signature: string; stacked: boolean; width: number };

const MONEY = /^(-?IDR) (.+)$/;

function Figure({ text, stacked }: { text: string; stacked: boolean }) {
  const parts = MONEY.exec(text);
  if (!parts || !stacked) return <span className="whitespace-nowrap">{text}</span>;
  return (
    <span className="inline-flex flex-col items-end leading-snug">
      <span className="font-normal text-ink-soft">{parts[1]}</span> <span className="whitespace-nowrap">{parts[2]}</span>
    </span>
  );
}

/**
 * Amounts stay on one line while the table fits. When it does not, "IDR" moves above the figure so every
 * column fits; only when even that is too wide (phones, enlarged text) does the table scroll sideways.
 */
export function ReportTable({ caption, kind, columns, periods, total }: Props) {
  const regionRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const [fit, setFit] = useState<Fit>({ signature: "", stacked: false, width: 0 });

  const lines = total ? [...periods, total] : periods;
  const signature = columns
    .map((column) => `${column.id}:${Math.max(0, ...lines.map((line) => figureText(column, line.figures).length))}`)
    .join("|");
  const stacked = fit.signature === signature && fit.stacked;

  useLayoutEffect(() => {
    const region = regionRef.current;
    const table = tableRef.current;
    if (!region || !table) return;
    const decide = () => {
      setFit((previous) => {
        const base = previous.signature === signature ? previous : { signature, stacked: false, width: 0 };
        if (!base.stacked) {
          const needed = table.offsetWidth;
          if (needed > region.clientWidth + 1) return { signature, stacked: true, width: needed };
          return base;
        }
        return region.clientWidth >= base.width ? { ...base, stacked: false } : base;
      });
    };
    decide();
    const observer = new ResizeObserver(decide);
    observer.observe(region);
    return () => observer.disconnect();
  }, [signature]);

  const cell = (column: ReportColumn, index: number, line: ReportLine) =>
    index === 0 ? (
      <span className="font-semibold">{tableLabel(kind, line)}</span>
    ) : (
      <Figure text={figureText(column, line.figures)} stacked={stacked} />
    );

  return (
    <div ref={regionRef} role="region" aria-label={caption} tabIndex={0} className="overflow-x-auto rounded-card border border-line bg-surface">
      <table ref={tableRef} className="w-full border-collapse text-base tabular-nums">
        <caption className="sr-only">{caption}</caption>
        <thead data-surface="dark" className="bg-nav text-nav-ink">
          <tr>
            {columns.map((column, index) => (
              <th
                key={column.id}
                scope="col"
                className={cn(
                  "bg-nav px-2 py-2 align-bottom font-bold leading-snug",
                  index === 0 ? "sticky left-0 z-10 px-3 text-left" : "text-right",
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {periods.map((line) => (
            <tr key={line.id} className="border-t border-line">
              {columns.map((column, index) => (
                <td
                  key={column.id}
                  className={cn(
                    "px-2 py-2 align-top",
                    index === 0 ? "sticky left-0 z-10 bg-surface px-3 text-left shadow-[inset_-1px_0_0_var(--color-line)]" : "text-right font-bold",
                  )}
                >
                  {cell(column, index, line)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {total && (
          <tfoot>
            <tr className="border-t-2 border-ink/30 bg-sunken font-bold">
              {columns.map((column, index) => (
                <td
                  key={column.id}
                  className={cn("px-2 py-2 align-top", index === 0 ? "sticky left-0 z-10 bg-sunken px-3 text-left shadow-[inset_-1px_0_0_var(--color-line)]" : "text-right")}
                >
                  {cell(column, index, total)}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
