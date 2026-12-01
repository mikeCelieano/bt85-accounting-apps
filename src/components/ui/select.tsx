import { ChevronDown } from "lucide-react";
import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "./cn";
import { Field, controlClasses, describedBy, fieldIds } from "./field";

export type SelectProps = Omit<ComponentProps<"select">, "size"> & {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  optional?: boolean;
  /** Shown as a disabled first option while nothing is chosen. */
  placeholder?: string;
};

export function SelectChevron() {
  return <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-ink-soft" />;
}

export const selectClasses = cn(controlClasses, "appearance-none pr-10");

export function Select({ label, hint, error, optional, placeholder, id, className, children, value, ...rest }: SelectProps) {
  const generated = useId();
  const ids = fieldIds(id ?? generated);

  return (
    <Field ids={ids} label={label} hint={hint} error={error} optional={optional}>
      <div className="relative">
        <select
          {...rest}
          value={value}
          id={ids.control}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(ids, { hint: Boolean(hint), error: Boolean(error) })}
          className={cn(selectClasses, className)}
        >
          {placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {children}
        </select>
        <SelectChevron />
      </div>
    </Field>
  );
}
