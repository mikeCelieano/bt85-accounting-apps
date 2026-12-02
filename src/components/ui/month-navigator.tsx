"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useId } from "react";
import { MONTH_NAMES, addMonths, formatMonthYear, monthOf, todayWIB } from "@/lib/format";
import { buttonClasses } from "./button";
import { cn } from "./cn";
import { selectClasses, SelectChevron } from "./select";

export type MonthNavigatorProps = {
  /** `YYYY-MM`. */
  value: string;
  onChange: (value: string) => void;
  /** Earliest month that may be chosen, `YYYY-MM`. */
  min?: string;
  /** Latest month that may be chosen, `YYYY-MM`. */
  max?: string;
  /** One row on a phone: the neighbouring months by short name around a single month-and-year list. */
  compact?: boolean;
  className?: string;
};

const MAX_LISTED_MONTHS = 120;
const UNBOUNDED_MONTHS = 72;

const shortName = (month: string) => MONTH_NAMES[Number(month.slice(5, 7)) - 1].slice(0, 3);
const fullName = (month: string) => MONTH_NAMES[Number(month.slice(5, 7)) - 1];

function monthList(value: string, min?: string, max?: string): string[] {
  const newest = max && max > value ? max : value;
  const months: string[] = [];
  for (let month = newest; months.length < MAX_LISTED_MONTHS && (min ? month >= min : months.length < UNBOUNDED_MONTHS); month = addMonths(month, -1)) {
    months.push(month);
  }
  return months.includes(value) ? months : [value, ...months];
}

function CompactMonthNavigator({ value, onChange, min, max, className }: Omit<MonthNavigatorProps, "compact">) {
  const listId = useId();
  const atMin = Boolean(min) && value <= (min as string);
  const atMax = Boolean(max) && value >= (max as string);
  const before = addMonths(value, -1);
  const after = addMonths(value, 1);
  const edge = "shrink-0 gap-1! px-[6px]!";

  // One row when the longest label ("September 2026") fits next to both buttons; otherwise the list takes its own row above them.
  // Full width because the size container has no intrinsic width: inside a wrapping flex row it would collapse to nothing.
  return (
    <fieldset className={cn("w-full min-w-0", className)}>
      <legend className="sr-only">Pilih bulan</legend>
      <div className="@container">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-disabled={atMin || undefined}
            aria-label={`Bulan sebelumnya, ${fullName(before)}`}
            onClick={() => !atMin && onChange(before)}
            className={cn(buttonClasses({ variant: "secondary", size: "touch" }), edge, "@max-[20.5rem]:flex-1")}
          >
            <ChevronLeft aria-hidden className="size-4 shrink-0" />
            <span>{shortName(before)}</span>
          </button>
          <div className="relative order-first basis-full @min-[20.5rem]:order-none @min-[20.5rem]:min-w-0 @min-[20.5rem]:flex-1 @min-[20.5rem]:basis-0">
            <label htmlFor={listId} className="sr-only">
              Bulan dan tahun
            </label>
            <select id={listId} value={value} onChange={(event) => onChange(event.currentTarget.value)} className={cn(selectClasses, "pr-8! font-bold")}>
              {monthList(value, min, max).map((month) => (
                <option key={month} value={month}>
                  {formatMonthYear(month)}
                </option>
              ))}
            </select>
            <SelectChevron />
          </div>
          <button
            type="button"
            aria-disabled={atMax || undefined}
            aria-label={`Bulan berikutnya, ${fullName(after)}`}
            onClick={() => !atMax && onChange(after)}
            className={cn(buttonClasses({ variant: "secondary", size: "touch" }), edge, "@max-[20.5rem]:flex-1")}
          >
            <span>{shortName(after)}</span>
            <ChevronRight aria-hidden className="size-4 shrink-0" />
          </button>
        </div>
      </div>
    </fieldset>
  );
}

function clamp(month: string, min?: string, max?: string): string {
  if (min && month < min) return min;
  if (max && month > max) return max;
  return month;
}

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** A value that is not `YYYY-MM` would make the month arithmetic throw, so it falls back to the current month. */
function sanitized(props: Omit<MonthNavigatorProps, "compact">): Omit<MonthNavigatorProps, "compact"> {
  const valid = (month?: string) => (month !== undefined && MONTH_PATTERN.test(month) ? month : undefined);
  const min = valid(props.min);
  const max = valid(props.max);
  const value = MONTH_PATTERN.test(props.value) ? props.value : clamp(monthOf(todayWIB()), min, max);
  return { ...props, value, min, max };
}

export function MonthNavigator({ compact = false, ...props }: MonthNavigatorProps) {
  const safe = sanitized(props);
  return compact ? <CompactMonthNavigator {...safe} /> : <FullMonthNavigator {...safe} />;
}

function FullMonthNavigator({ value, onChange, min, max, className }: Omit<MonthNavigatorProps, "compact">) {
  const monthId = useId();
  const yearId = useId();
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));

  const firstYear = min ? Number(min.slice(0, 4)) : year - 5;
  const lastYear = max ? Number(max.slice(0, 4)) : year + 1;
  const years = Array.from({ length: Math.max(lastYear, year) - Math.min(firstYear, year) + 1 }, (_, i) => Math.min(firstYear, year) + i);

  const atMin = Boolean(min) && value <= (min as string);
  const atMax = Boolean(max) && value >= (max as string);
  const monthKey = (m: number, y = year) => `${y}-${String(m).padStart(2, "0")}`;

  // aria-disabled instead of disabled keeps keyboard focus on the button when the edge is reached.
  const step = (delta: number, blocked: boolean) => () => {
    if (!blocked) onChange(addMonths(value, delta));
  };

  return (
    <fieldset className={cn("min-w-0", className)}>
      <legend className="sr-only">Pilih bulan</legend>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-disabled={atMin || undefined}
          onClick={step(-1, atMin)}
          className={cn(buttonClasses({ variant: "secondary", size: "touch" }), "whitespace-nowrap max-sm:order-2 max-sm:flex-1 max-sm:px-[8px]")}
        >
          <ChevronLeft aria-hidden className="size-5 shrink-0" />
          <span>Bulan sebelumnya</span>
        </button>

        <div className="flex gap-2 max-sm:order-1 max-sm:w-full">
          <div className="relative flex-1 sm:w-40">
            <label htmlFor={monthId} className="sr-only">
              Bulan
            </label>
            <select
              id={monthId}
              value={month}
              onChange={(event) => onChange(clamp(monthKey(Number(event.currentTarget.value)), min, max))}
              className={selectClasses}
            >
              {MONTH_NAMES.map((name, index) => {
                const key = monthKey(index + 1);
                const outside = Boolean((min && key < min) || (max && key > max));
                return (
                  <option key={name} value={index + 1} disabled={outside}>
                    {name}
                  </option>
                );
              })}
            </select>
            <SelectChevron />
          </div>
          <div className="relative flex-1 sm:w-32">
            <label htmlFor={yearId} className="sr-only">
              Tahun
            </label>
            <select
              id={yearId}
              value={year}
              onChange={(event) => onChange(clamp(monthKey(month, Number(event.currentTarget.value)), min, max))}
              className={selectClasses}
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <SelectChevron />
          </div>
        </div>

        <button
          type="button"
          aria-disabled={atMax || undefined}
          onClick={step(1, atMax)}
          className={cn(buttonClasses({ variant: "secondary", size: "touch" }), "whitespace-nowrap max-sm:order-3 max-sm:flex-1 max-sm:px-[8px]")}
        >
          <span>Bulan berikutnya</span>
          <ChevronRight aria-hidden className="size-5 shrink-0" />
        </button>
      </div>
    </fieldset>
  );
}
