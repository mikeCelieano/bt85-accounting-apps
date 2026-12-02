"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { cn } from "@/components/ui";
import { figureText, hasActivity, tableLabel, type ReportColumn, type ReportKind, type ReportLine } from "./model";

type Props = {
  caption: string;
  kind: ReportKind;
  /** The columns to show; the first one holds the period. */
  columns: ReportColumn[];
  periods: ReportLine[];
  total: ReportLine | undefined;
  /** Title of the summary card, e.g. "Ringkasan 2026". */
  summaryTitle: string;
};

const SUMMARY_IDS = ["pendapatan", "laba_kotor", "biaya_operasional", "laba_bersih", "closing"];
const HEADLINE_IDS = ["laba_bersih", "closing"];

type Group = { type: "empty"; key: string; text: string } | { type: "period"; key: string; line: ReportLine };

function groupPeriods(kind: ReportKind, periods: ReportLine[]): Group[] {
  const groups: Group[] = [];
  let run: ReportLine[] = [];
  const flush = () => {
    if (run.length === 0) return;
    const first = tableLabel(kind, run[0]);
    const last = tableLabel(kind, run[run.length - 1]);
    groups.push({ type: "empty", key: `empty-${run[0].id}`, text: `${run.length === 1 ? first : `${first}–${last}`}: belum ada catatan` });
    run = [];
  };
  for (const line of periods) {
    if (hasActivity(line.figures)) {
      flush();
      groups.push({ type: "period", key: line.id, line });
    } else {
      run.push(line);
    }
  }
  flush();
  return groups;
}

function pick(columns: ReportColumn[], ids: string[], fallbackCount: number): ReportColumn[] {
  const chosen = ids.map((id) => columns.find((column) => column.id === id)).filter((column): column is ReportColumn => Boolean(column));
  return chosen.length > 0 ? chosen : columns.slice(0, fallbackCount);
}

function PeriodRow({ kind, line, columns, headline }: { kind: ReportKind; line: ReportLine; columns: ReportColumn[]; headline: ReportColumn[] }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-target w-full flex-col gap-1 px-3 py-2 text-left focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus"
      >
        <span className="flex items-center justify-between gap-3">
          <span className="font-bold text-ink">{tableLabel(kind, line)}</span>
          <span className="flex items-center gap-1 font-bold text-primary">
            <span className="sr-only">{open ? "Sembunyikan rincian" : "Lihat rincian"}</span>
            <ChevronDown aria-hidden className={cn("size-5 transition-transform", open && "rotate-180")} />
          </span>
        </span>
        {headline.length > 0 && (
          <span className="grid grid-cols-2 gap-x-3">
            {headline.map((column) => (
              <span key={column.id} className="flex min-w-0 flex-col leading-snug">
                <span className="text-ink-soft">{column.header}</span>
                <span className="font-bold tabular-nums">{figureText(column, line.figures)}</span>
              </span>
            ))}
          </span>
        )}
      </button>
      <dl id={panelId} hidden={!open} className="divide-y divide-line border-t border-line bg-sunken/50 px-3">
        {columns.map((column) => (
          <div key={column.id} className="flex items-baseline justify-between gap-x-3 py-1.5">
            <dt className="text-ink-soft">{column.header}</dt>
            <dd className="font-bold tabular-nums">{figureText(column, line.figures)}</dd>
          </div>
        ))}
      </dl>
    </li>
  );
}

/** The report on a phone: a summary card, then one tappable row per period that opens to show every chosen column. */
export function ReportCards({ caption, kind, columns, periods, total, summaryTitle }: Props) {
  const amounts = columns.slice(1);
  const summary = pick(amounts, SUMMARY_IDS.filter((id) => amounts.some((column) => column.id === id)), 5);
  const headline = pick(amounts, HEADLINE_IDS, 2);
  const groups = groupPeriods(kind, periods);
  // A period that equals the summary right above it (the only active month or year) needs no figures of its own.
  const repeatsSummary = (line: ReportLine) =>
    total !== undefined && headline.every((column) => summary.includes(column) && figureText(column, line.figures) === figureText(column, total.figures));

  return (
    <div className="flex flex-col gap-3">
      {total && (
        <section aria-label={summaryTitle} className="rounded-card border border-line bg-surface px-3 py-2">
          <h2 className="text-lg font-bold text-ink">{summaryTitle}</h2>
          <dl className="divide-y divide-line">
            {summary.map((column) => (
              <div key={column.id} className="flex items-baseline justify-between gap-x-3 py-1.5">
                <dt className="text-ink-soft">{column.header}</dt>
                <dd className="font-bold tabular-nums">{figureText(column, total.figures)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <ul aria-label={caption} className="flex flex-col divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
        {groups.map((group) =>
          group.type === "empty" ? (
            <li key={group.key} className="px-3 py-2 text-ink-soft">
              {group.text}
            </li>
          ) : (
            <PeriodRow key={group.key} kind={kind} line={group.line} columns={amounts} headline={repeatsSummary(group.line) ? [] : headline} />
          ),
        )}
      </ul>
    </div>
  );
}

/** The daily report on a phone: the date with its closing saldo, then the other figures two to a row with the label above. */
export function DayCards({ caption, columns, periods, total }: Pick<Props, "caption" | "columns" | "periods" | "total">) {
  const closing = columns.find((column) => column.id === "closing");
  const figures = columns.slice(1).filter((column) => column !== closing);

  return (
    <div className="flex flex-col gap-3">
      <ul aria-label={caption} className="flex flex-col divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
        {periods.map((line) => (
          <li key={line.id} className="px-3 py-2">
            <div className="flex items-start justify-between gap-x-3">
              <span className="min-w-0 font-bold text-ink">{line.label}</span>
              {closing && (
                <span className="flex shrink-0 flex-col items-end leading-snug">
                  <span className="text-ink-soft">{closing.header}</span>
                  <span className="font-bold tabular-nums">{figureText(closing, line.figures)}</span>
                </span>
              )}
            </div>
            <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1">
              {figures.map((column) => (
                <div key={column.id} className="flex min-w-0 flex-col leading-snug">
                  <dt className="text-ink-soft">{column.header}</dt>
                  <dd className="font-bold tabular-nums">{figureText(column, line.figures)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
      {total && (
        <section aria-label="Total" className="rounded-card border border-line bg-sunken/50 px-3 py-2">
          <h2 className="text-lg font-bold text-ink">Total</h2>
          <dl className="divide-y divide-line">
            {columns.slice(1).map((column) => (
              <div key={column.id} className="flex items-baseline justify-between gap-x-3 py-1.5">
                <dt className="text-ink-soft">{column.header}</dt>
                <dd className="font-bold tabular-nums">{figureText(column, total.figures)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}
