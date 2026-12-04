"use client";

import { useMemo, useState } from "react";
import { DateField, SegmentedControl, Select } from "@/components/ui";
import {
  comparisonPeriod,
  describePeriod,
  initialSelection,
  monthOptions,
  PERIOD_MODES,
  periodProblem,
  resolvePeriod,
  selectMode,
  selectMonth,
  selectYear,
  yearOptions,
  type Period,
  type PeriodMode,
  type PeriodSelection,
} from "./period";

export type PeriodState = {
  selection: PeriodSelection;
  period: Period;
  /** The calendar month or year the figures are set against; null for a custom range, which is not compared. */
  comparison: Period | null;
  problem: string | null;
  setMode: (mode: PeriodMode) => void;
  setMonth: (month: number) => void;
  setYear: (year: number) => void;
  setCustom: (custom: Period) => void;
};

export function usePeriodState(today: string): PeriodState {
  const [selection, setSelection] = useState(() => initialSelection(today));
  return useMemo(() => {
    const period = resolvePeriod(selection, today);
    return {
      selection,
      period,
      comparison: comparisonPeriod(selection),
      problem: periodProblem(period),
      setMode: (mode) => setSelection((current) => selectMode(current, mode, today)),
      setMonth: (month) => setSelection((current) => selectMonth(current, month, today)),
      setYear: (year) => setSelection((current) => selectYear(current, year, today)),
      setCustom: (custom) => setSelection((current) => ({ ...current, custom })),
    };
  }, [selection, today]);
}

export function PeriodPicker({ state, today }: { state: PeriodState; today: string }) {
  const { selection, period, comparison, problem } = state;
  const years = yearOptions(today);
  const months = monthOptions(selection.year, today);
  return (
    <div className="flex flex-col gap-3">
      <SegmentedControl legend="Periode dasbor" options={PERIOD_MODES} value={selection.mode} onChange={state.setMode} />
      <div className="grid max-w-2xl gap-3 sm:grid-cols-2">
        {selection.mode === "month" && (
          <Select label="Bulan" value={selection.month} onChange={(event) => state.setMonth(Number(event.target.value))}>
            {months.map((month) => (
              <option key={month.value} value={month.value}>
                {month.label}
              </option>
            ))}
          </Select>
        )}
        {selection.mode !== "custom" && (
          <Select label="Tahun" value={selection.year} onChange={(event) => state.setYear(Number(event.target.value))}>
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </Select>
        )}
        {selection.mode === "custom" && (
          <>
            <DateField
              label="Dari tanggal"
              value={selection.custom.from}
              max={today}
              today={today}
              onChange={(from) => state.setCustom({ ...selection.custom, from })}
            />
            <DateField
              label="Sampai tanggal"
              value={selection.custom.to}
              max={today}
              today={today}
              onChange={(to) => state.setCustom({ ...selection.custom, to })}
            />
          </>
        )}
      </div>
      {problem && (
        <p role="alert" className="text-base font-semibold text-bahaya">
          {problem}
        </p>
      )}
      <div aria-live="polite" className="text-base text-ink-soft empty:hidden">
        {!problem && (
          <>
            <p>Periode: {describePeriod(period)}</p>
            {comparison && <p>Dibandingkan dengan: {describePeriod(comparison)}</p>}
          </>
        )}
      </div>
    </div>
  );
}
