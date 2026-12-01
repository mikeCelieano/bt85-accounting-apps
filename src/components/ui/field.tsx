import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";

export const controlClasses = cn(
  "block w-full min-h-target rounded-control border border-edge bg-surface px-[12px] py-2",
  "text-base text-ink transition-colors duration-150",
  "focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-0",
  "disabled:cursor-not-allowed disabled:border-line disabled:bg-sunken disabled:text-placeholder",
  "aria-invalid:border-bahaya aria-invalid:shadow-[0_0_0_1px_var(--color-bahaya)]",
);

export type FieldIds = { control: string; hint: string; error: string };

export function fieldIds(id: string): FieldIds {
  return { control: id, hint: `${id}-hint`, error: `${id}-error` };
}

export function describedBy(ids: FieldIds, flags: { hint?: boolean; error?: boolean }, extra?: string): string | undefined {
  const parts = [flags.hint && ids.hint, flags.error && ids.error, extra].filter(Boolean);
  return parts.length ? parts.join(" ") : undefined;
}

type FieldProps = {
  ids: FieldIds;
  label: string;
  optional?: boolean;
  hint?: ReactNode;
  error?: string | null;
  className?: string;
  children: ReactNode;
};

export function Field({ ids, label, optional, hint, error, className, children }: FieldProps) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={ids.control} className="text-base font-bold text-ink">
        {label}
        {optional && <span className="font-normal text-ink-soft"> (opsional)</span>}
      </label>
      {hint && (
        <p id={ids.hint} className="text-base text-ink-soft">
          {hint}
        </p>
      )}
      {children}
      {error && <FieldError id={ids.error}>{error}</FieldError>}
    </div>
  );
}

export function FieldError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="flex items-start gap-2 text-base font-semibold text-bahaya">
      <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
