import { Check } from "lucide-react";
import { useId, type ReactNode } from "react";
import { cn } from "./cn";
import { FieldError } from "./field";

type Choice = {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
};

export type ChoiceGridProps = {
  legend: string;
  options: Choice[];
  value: string | null;
  onChange: (value: string) => void;
  hint?: ReactNode;
  error?: string | null;
  optional?: boolean;
  name?: string;
  /** `1` stacks long lists; `auto` fits as many columns as the width and text size allow. */
  columns?: 1 | "auto";
};

export function ChoiceGrid({
  legend,
  options,
  value,
  onChange,
  hint,
  error,
  optional,
  name,
  columns = "auto",
}: ChoiceGridProps) {
  const generated = useId();
  const group = name ?? generated;
  const hintId = `${group}-hint`;
  const errorId = `${group}-error`;

  return (
    <fieldset
      className="flex min-w-0 flex-col gap-1"
      aria-describedby={[hint && hintId, error && errorId].filter(Boolean).join(" ") || undefined}
    >
      <legend className="mb-1 text-base font-bold text-ink">
        {legend}
        {optional && <span className="font-normal text-ink-soft"> (opsional)</span>}
      </legend>
      {hint && (
        <p id={hintId} className="text-base leading-snug text-ink-soft">
          {hint}
        </p>
      )}
      <div
        className={cn(
          "grid gap-2",
          columns === "auto" ? "grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))]" : "grid-cols-1",
        )}
      >
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              "group/choice relative flex min-h-target cursor-pointer items-start gap-2.5 rounded-control border border-edge bg-surface px-[12px] py-[8px]",
              "transition-colors duration-150 hover:bg-sunken",
              "has-checked:border-primary has-checked:bg-primary-soft has-checked:shadow-[0_0_0_1px_var(--color-primary)]",
              "has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus",
              "has-disabled:cursor-not-allowed has-disabled:border-line has-disabled:bg-sunken has-disabled:text-placeholder has-disabled:hover:bg-sunken",
              error && "border-bahaya",
            )}
          >
            <input
              type="radio"
              name={group}
              value={option.value}
              checked={value === option.value}
              disabled={option.disabled}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            <span
              aria-hidden
              className="mt-px flex size-5 shrink-0 items-center justify-center rounded-full border-2 border-edge bg-surface text-white group-has-checked/choice:border-primary group-has-checked/choice:bg-primary"
            >
              <Check className="size-3.5 opacity-0 group-has-checked/choice:opacity-100" strokeWidth={3.5} />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="text-base font-bold leading-snug [overflow-wrap:anywhere]">{option.label}</span>
              {option.description && <span className="text-base leading-snug text-ink-soft">{option.description}</span>}
            </span>
          </label>
        ))}
      </div>
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </fieldset>
  );
}
