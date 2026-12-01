import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "./cn";
import { Field, controlClasses, describedBy, fieldIds } from "./field";

export type TextAreaProps = ComponentProps<"textarea"> & {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  optional?: boolean;
};

export function TextArea({ label, hint, error, optional, id, className, rows = 3, ...rest }: TextAreaProps) {
  const generated = useId();
  const ids = fieldIds(id ?? generated);
  return (
    <Field ids={ids} label={label} hint={hint} error={error} optional={optional}>
      <textarea
        autoCapitalize="sentences"
        {...rest}
        id={ids.control}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(ids, { hint: Boolean(hint), error: Boolean(error) })}
        className={cn(controlClasses, "resize-y leading-relaxed", className)}
      />
    </Field>
  );
}
