import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Button, ButtonLink } from "./button";
import { cn } from "./cn";

export type PageHeaderProps = {
  title: string;
  description?: ReactNode;
  /** Link target for "Kembali". Use `onBack` instead when leaving needs a check first. */
  backHref?: string;
  onBack?: () => void;
  backLabel?: string;
  /** Sits beside the title when there is room (always from 640px up), below it otherwise. */
  actions?: ReactNode;
  /** Less space under the header, for long forms on small screens. */
  dense?: boolean;
};

export function PageHeader({ title, description, backHref, onBack, backLabel = "Kembali", actions, dense = false }: PageHeaderProps) {
  return (
    <header className={cn("flex flex-col gap-0.5", dense ? "mb-2 sm:mb-3" : "mb-4 md:mb-6")}>
      {backHref ? (
        <ButtonLink href={backHref} variant="ghost" size="sm" icon={ArrowLeft} className="-ml-[10px] self-start">
          {backLabel}
        </ButtonLink>
      ) : (
        onBack && (
          <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={onBack} className="-ml-[10px] self-start">
            {backLabel}
          </Button>
        )
      )}
      <div className={cn("flex items-end justify-between gap-x-4 gap-y-2", description ? "max-sm:flex-col max-sm:items-start" : "flex-wrap")}>
        <div className="min-w-0 flex-1 basis-40 max-sm:basis-auto">
          <h1 className="text-2xl font-bold text-ink [overflow-wrap:anywhere]">{title}</h1>
          {description && <p className="mt-0.5 text-base text-ink-soft">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}
