"use client";

import { useMemo, useState } from "react";
import { DateField, MonthNavigator, SegmentedControl, YearNavigator } from "@/components/ui";
import { usePhoneLayout } from "@/features/entries/viewport";
import {
  comparisonPeriod,
  describePeriod,
  initialSelection,
  monthRange,
  monthValue,
  PERIOD_MODES,
  periodProblem,
  resolvePeriod,
  selectMode,
  selectMonthValue,
  selectYear,
  yearRange,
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
  /** `YYYY-MM`. */
  setMonth: (value: string) => void;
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
      setMonth: (value) => setSelection((current) => selectMonthValue(current, value, today)),
      setYear: (year) => setSelection((current) => selectYear(current, year, today)),
      setCustom: (custom) => setSelection((current) => ({ ...current, custom })),
    };
  }, [selection, today]);
}

export function PeriodPicker({ state, today }: { state: PeriodState; today: string }) {
  const { selection, period, comparison, problem } = state;
  const phone = usePhoneLayout();
  const months = monthRange(today);
  const years = yearRange(today);
  return (
    <div className="flex flex-col gap-3">
      <SegmentedControl legend="Periode dasbor" options={PERIOD_MODES} value={selection.mode} onChange={state.setMode} />
      {selection.mode === "month" && <MonthNavigator compact={phone} value={monthValue(selection)} min={months.min} max={months.max} onChange={state.setMonth} />}
      {selection.mode === "year" && <YearNavigator compact={phone} value={selection.year} min={years.min} max={years.max} onChange={state.setYear} />}
      {selection.mode === "custom" && (
        <div className="grid max-w-2xl gap-3 sm:grid-cols-2">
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
        </div>
      )}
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
