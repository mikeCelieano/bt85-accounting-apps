"use client";

import { Eye, EyeOff } from "lucide-react";
import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { Button } from "./button";
import { cn } from "./cn";
import { Field, controlClasses, describedBy, fieldIds } from "./field";

export type PasswordFieldProps = Omit<ComponentProps<"input">, "size" | "type"> & {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  optional?: boolean;
};

export function PasswordField({ label, hint, error, optional, id, className, autoComplete, ...rest }: PasswordFieldProps) {
  const generated = useId();
  const ids = fieldIds(id ?? generated);
  const [visible, setVisible] = useState(false);

  return (
    <Field
      ids={ids}
      label={label}
      hint={hint}
      error={error}
      optional={optional}
      labelAction={
        <Button
          variant="ghost"
          size="sm"
          icon={visible ? EyeOff : Eye}
          aria-label={visible ? "Sembunyikan password" : "Lihat password"}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? "Sembunyikan" : "Lihat"}
        </Button>
      }
    >
      <input
        {...rest}
        id={ids.control}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete ?? "current-password"}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(ids, { hint: Boolean(hint), error: Boolean(error) })}
        className={cn(controlClasses, className)}
      />
    </Field>
  );
}
