import { useId, type ReactNode } from "react";
import { cn } from "@/components/ui";

/** A heading and what the table below it is about, with no box of its own: the table is the one bordered block. */
export function TableSection({ title, description, children, className }: { title: string; description?: ReactNode; children: ReactNode; className?: string }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={cn("flex flex-col gap-2", className)}>
      <div>
        <h2 id={headingId} className="text-lg font-bold text-ink [text-wrap:balance]">
          {title}
        </h2>
        {description && <p className="mt-0.5 text-base text-ink-soft">{description}</p>}
      </div>
      {children}
    </section>
  );
}
