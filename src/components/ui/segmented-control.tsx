"use client";

import { useId, type ReactNode } from "react";
import { cn } from "./cn";

type SegmentOption<T extends string> = { value: T; label: string; disabled?: boolean };

export type SegmentedControlProps<T extends string> = {
  legend: string;
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  showLegend?: boolean;
  hint?: ReactNode;
};

/**
 * A radio group drawn as separate bordered choices: arrow keys work and the choice is announced.
 * Choices share a row on a phone and stretch to fill it, so a wrapped row never leaves a gap.
 */
export function SegmentedControl<T extends string>({ legend, options, value, onChange, showLegend = false, hint }: SegmentedControlProps<T>) {
  const name = useId();
  const hintId = `${name}-hint`;
  return (
    <fieldset className="min-w-0" aria-describedby={hint ? hintId : undefined}>
      <legend className={showLegend ? "mb-1 text-base font-bold text-ink" : "sr-only"}>{legend}</legend>
      {hint && (
        <p id={hintId} className="mb-1.5 text-base leading-snug text-ink-soft">
          {hint}
        </p>
      )}
      <div className="flex max-w-full flex-wrap gap-1.5">
        {options.map((option) => (
          <label key={option.value} className="relative flex max-sm:flex-auto">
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
                "inline-flex min-h-target w-full cursor-pointer items-center justify-center rounded-control border border-edge bg-surface px-[14px] py-1 text-base font-bold leading-tight text-ink",
                "transition-colors duration-150 hover:bg-sunken",
                "peer-checked:border-nav peer-checked:bg-nav peer-checked:text-white peer-checked:hover:bg-nav",
                "peer-disabled:cursor-not-allowed peer-disabled:border-line peer-disabled:text-placeholder",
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
