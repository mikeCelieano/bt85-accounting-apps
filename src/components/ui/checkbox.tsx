import { Check } from "lucide-react";
import { useId, type ReactNode } from "react";
import { cn } from "./cn";

export type CheckboxProps = {
  label: string;
  description?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  name?: string;
  id?: string;
  disabled?: boolean;
};

export function Checkbox({ label, description, checked, onChange, name, id, disabled }: CheckboxProps) {
  const generated = useId();
  const inputId = id ?? generated;
  const descriptionId = `${inputId}-description`;

  return (
    <label
      htmlFor={inputId}
      className={cn(
        "group/check relative flex min-h-target cursor-pointer items-start gap-2.5 rounded-control border border-edge bg-surface px-[12px] py-[8px]",
        "transition-colors duration-150 hover:bg-sunken",
        "has-checked:border-primary has-checked:bg-primary-soft",
        "has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus",
        "has-disabled:cursor-not-allowed has-disabled:border-line has-disabled:bg-sunken has-disabled:text-placeholder has-disabled:hover:bg-sunken",
      )}
    >
      <input
        id={inputId}
        name={name}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.checked)}
        aria-describedby={description ? descriptionId : undefined}
        className="sr-only"
      />
      <span
        aria-hidden
        className="mt-px flex size-5 shrink-0 items-center justify-center rounded-box border-2 border-edge bg-surface text-white group-has-checked/check:border-primary group-has-checked/check:bg-primary"
      >
        <Check className="size-3.5 opacity-0 group-has-checked/check:opacity-100" strokeWidth={3.5} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-base font-bold leading-snug [overflow-wrap:anywhere]">{label}</span>
        {description && (
          <span id={descriptionId} className="text-base leading-snug text-ink-soft">
            {description}
          </span>
        )}
      </span>
    </label>
  );
}
