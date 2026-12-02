import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";

export const controlClasses = cn(
  "block w-full min-h-target rounded-control border border-edge bg-surface px-[12px] py-[6px]",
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
  /** A quiet control on the label's row, for example "Lihat" on a password. */
  labelAction?: ReactNode;
  className?: string;
  children: ReactNode;
};

export function Field({ ids, label, optional, hint, error, labelAction, className, children }: FieldProps) {
  const labelNode = (
    <label htmlFor={ids.control} className="text-base font-bold text-ink">
      {label}
      {optional && <span className="font-normal text-ink-soft"> (opsional)</span>}
    </label>
  );
  const hintNode = hint && (
    <p id={ids.hint} className={cn("text-base leading-snug text-ink-soft", labelAction ? "col-span-2 row-start-2" : false)}>
      {hint}
    </p>
  );
  const errorNode = error && <FieldError id={ids.error}>{error}</FieldError>;

  if (labelAction) {
    // The action comes last in the DOM so Tab reaches the field first; the grid draws it on the label's row.
    return (
      <div className={cn("grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1", className)}>
        {labelNode}
        {hintNode}
        <div className={cn("col-span-2 flex flex-col gap-1", hint ? "row-start-3" : "row-start-2")}>
          {children}
          {errorNode}
        </div>
        <div className="col-start-2 row-start-1 -my-1 -mr-[10px]">{labelAction}</div>
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      {labelNode}
      {hintNode}
      {children}
      {errorNode}
    </div>
  );
}

export function FieldError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="flex items-start gap-1.5 text-base font-semibold leading-snug text-bahaya">
      <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
