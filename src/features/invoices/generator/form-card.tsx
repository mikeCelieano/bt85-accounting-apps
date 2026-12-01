import type { ReactNode } from "react";
import { cn } from "@/components/ui";

/** One group of the invoice form. Without a title the fields' own labels already say what the group is, so `label` names it for screen readers. */
export function FormCard({
  title,
  description,
  label,
  children,
  className,
}: {
  title?: string;
  description?: ReactNode;
  label?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section aria-label={title ? undefined : label} className={cn("rounded-card border border-line bg-surface p-[12px] sm:p-[16px]", className)}>
      {title && (
        <div className="mb-2">
          <h2 className="text-lg font-bold text-ink [text-wrap:balance]">{title}</h2>
          {description && <p className="text-base text-ink-soft">{description}</p>}
        </div>
      )}
      {children}
    </section>
  );
}
