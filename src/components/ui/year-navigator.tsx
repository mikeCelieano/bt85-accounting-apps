"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useId } from "react";
import { Button } from "./button";
import { cn } from "./cn";
import { Select } from "./select";

const STEP_BUTTON =
  "inline-flex min-h-target shrink-0 items-center justify-center gap-2 rounded-control border border-edge bg-surface px-[12px] font-bold text-ink hover:bg-sunken aria-disabled:cursor-not-allowed aria-disabled:border-line aria-disabled:bg-sunken aria-disabled:text-placeholder";

export function YearNavigator({
  value,
  min,
  max,
  onChange,
  compact = false,
  className,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (year: number) => void;
  /** One row on a phone: the neighbouring years around a single year list. */
  compact?: boolean;
  className?: string;
}) {
  const years = Array.from({ length: max - min + 1 }, (_, index) => max - index);
  const atMin = value <= min;
  const atMax = value >= max;
  const listId = useId();

  // One row when the year list fits between both buttons; otherwise the list takes its own row above them.
  if (compact) {
    return (
      <fieldset className={cn("w-full min-w-0", className)}>
        <legend className="sr-only">Pilih tahun</legend>
        <div className="@container">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-disabled={atMin || undefined}
              aria-label={`Tahun sebelumnya, ${value - 1}`}
              onClick={() => !atMin && onChange(value - 1)}
              className={cn(STEP_BUTTON, "@max-[19.5rem]:flex-1")}
            >
              <ChevronLeft aria-hidden className="size-5 shrink-0" />
              <span className="tabular-nums">{value - 1}</span>
            </button>
            <div className="order-first basis-full @min-[19.5rem]:order-none @min-[19.5rem]:min-w-0 @min-[19.5rem]:flex-1 @min-[19.5rem]:basis-0 [&_label]:sr-only">
              <Select label="Tahun" id={listId} value={value} onChange={(event) => onChange(Number(event.currentTarget.value))} className="font-bold">
                {years.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </Select>
            </div>
            <button
              type="button"
              aria-disabled={atMax || undefined}
              aria-label={`Tahun berikutnya, ${value + 1}`}
              onClick={() => !atMax && onChange(value + 1)}
              className={cn(STEP_BUTTON, "@max-[19.5rem]:flex-1")}
            >
              <span className="tabular-nums">{value + 1}</span>
              <ChevronRight aria-hidden className="size-5 shrink-0" />
            </button>
          </div>
        </div>
      </fieldset>
    );
  }

  return (
    <div className={cn("flex flex-wrap items-end gap-2", className)}>
      <Button
        variant="secondary"
        icon={ChevronLeft}
        aria-disabled={atMin || undefined}
        onClick={() => !atMin && onChange(value - 1)}
        className="max-sm:order-2 max-sm:flex-1 sm:whitespace-nowrap"
      >
        Tahun sebelumnya
      </Button>
      <div className="max-sm:order-1 max-sm:w-full">
        <Select label="Tahun" value={value} onChange={(event) => onChange(Number(event.currentTarget.value))}>
          {years.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </Select>
      </div>
      <Button variant="secondary" aria-disabled={atMax || undefined} onClick={() => !atMax && onChange(value + 1)} className="max-sm:order-3 max-sm:flex-1 sm:whitespace-nowrap">
        <span className="inline-flex items-center gap-2">
          Tahun berikutnya
          <ChevronRight aria-hidden className="size-5 shrink-0" />
        </span>
      </Button>
    </div>
  );
}
