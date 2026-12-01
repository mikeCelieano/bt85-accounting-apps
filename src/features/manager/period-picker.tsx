"use client";

import { useMemo, useState } from "react";
import { DateField, SegmentedControl } from "@/components/ui";
import { formatDateSafe } from "@/lib/format";
import {
  PRESET_LABELS,
  periodProblem,
  resolvePreset,
  type Period,
  type PresetId,
} from "./period";

export type PeriodState = {
  preset: PresetId;
  custom: Period;
  period: Period;
  problem: string | null;
  setPreset: (preset: PresetId) => void;
  setCustom: (custom: Period) => void;
};

export function usePeriodState(initial: PresetId, today: string): PeriodState {
  const [preset, setPreset] = useState<PresetId>(initial);
  const [custom, setCustom] = useState<Period>({ from: today, to: today });
  return useMemo(() => {
    const period = resolvePreset(preset, today, custom);
    return { preset, custom, period, problem: periodProblem(period), setPreset, setCustom };
  }, [preset, custom, today]);
}

export function PeriodPicker({
  legend,
  presets,
  state,
  today,
  showLegend = false,
}: {
  legend: string;
  presets: PresetId[];
  state: PeriodState;
  today: string;
  showLegend?: boolean;
}) {
  const options = presets.map((value) => ({ value, label: PRESET_LABELS[value] }));
  return (
    <div className="flex flex-col gap-3">
      <SegmentedControl legend={legend} options={options} value={state.preset} onChange={state.setPreset} showLegend={showLegend} />
      {state.preset === "custom" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <DateField
            label="Dari tanggal"
            value={state.custom.from}
            max={today}
            today={today}
            onChange={(from) => state.setCustom({ ...state.custom, from })}
          />
          <DateField
            label="Sampai tanggal"
            value={state.custom.to}
            max={today}
            today={today}
            onChange={(to) => state.setCustom({ ...state.custom, to })}
          />
        </div>
      )}
      {state.problem ? (
        <p role="alert" className="text-base font-semibold text-bahaya">
          {state.problem}
        </p>
      ) : (
        <p className="text-base text-ink-soft">
          Periode: {formatDateSafe(state.period.from)}
          {state.period.from === state.period.to ? "" : ` sampai ${formatDateSafe(state.period.to)}`}
        </p>
      )}
    </div>
  );
}
