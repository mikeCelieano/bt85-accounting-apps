"use client";

import { useId } from "react";
import { cn } from "./cn";

type SegmentOption<T extends string> = { value: T; label: string; disabled?: boolean };

export type SegmentedControlProps<T extends string> = {
  legend: string;
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  showLegend?: boolean;
};

/** A radio group drawn as joined buttons: arrow keys work and the choice is announced. */
export function SegmentedControl<T extends string>({ legend, options, value, onChange, showLegend = false }: SegmentedControlProps<T>) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className={showLegend ? "mb-1.5 text-base font-bold text-ink" : "sr-only"}>{legend}</legend>
      <div className="inline-flex max-w-full flex-wrap gap-px overflow-hidden rounded-control border border-edge bg-edge">
        {options.map((option) => (
          <label key={option.value} className="relative flex">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              disabled={option.disabled}
              onChange={() => onChange(option.value)}
              className="peer sr-only"
            />
            <span
              className={cn(
                "inline-flex min-h-target cursor-pointer items-center justify-center bg-surface px-[16px] py-1.5 text-base font-bold text-ink",
                "transition-colors duration-150 hover:bg-sunken",
                "peer-checked:bg-nav peer-checked:text-white peer-checked:hover:bg-nav",
                "peer-disabled:cursor-not-allowed peer-disabled:text-placeholder",
                "peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus",
              )}
            >
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
