import { useId, type ChangeEvent, type ComponentProps, type FocusEvent, type ReactNode } from "react";
import { capitalizeWords as capitalize } from "@/lib/format";
import { capitalizeField, replaceFieldText } from "./capitalize-input";
import { cn } from "./cn";
import { Field, controlClasses, describedBy, fieldIds } from "./field";

export type TextFieldProps = Omit<ComponentProps<"input">, "size"> & {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  optional?: boolean;
  /** For names: each word starts with a capital as it is typed, and phone keyboards are asked to do the same. */
  capitalizeWords?: boolean;
};

export function TextField({ label, hint, error, optional, capitalizeWords = false, id, className, onChange, onBlur, ...rest }: TextFieldProps) {
  const generated = useId();
  const ids = fieldIds(id ?? generated);

  const change = (event: ChangeEvent<HTMLInputElement>) => {
    // A word still being composed by a phone keyboard must not be rewritten under it.
    if (capitalizeWords && !(event.nativeEvent as InputEvent).isComposing) capitalizeField(event.currentTarget);
    onChange?.(event);
  };

  const leave = (event: FocusEvent<HTMLInputElement>) => {
    const field = event.currentTarget;
    if (capitalizeWords && capitalize(field.value) !== field.value) replaceFieldText(field, capitalize(field.value));
    onBlur?.(event);
  };

  return (
    <Field ids={ids} label={label} hint={hint} error={error} optional={optional}>
      <input
        {...rest}
        {...(capitalizeWords ? { autoCapitalize: "words", autoCorrect: "off", spellCheck: false } : null)}
        id={ids.control}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(ids, { hint: Boolean(hint), error: Boolean(error) })}
        onChange={change}
        onBlur={leave}
        className={cn(controlClasses, className)}
      />
    </Field>
  );
}
