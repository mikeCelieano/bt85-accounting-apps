import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Button, ButtonLink } from "./button";

export type PageHeaderProps = {
  title: string;
  description?: ReactNode;
  /** Link target for "Kembali". Use `onBack` instead when leaving needs a check first. */
  backHref?: string;
  onBack?: () => void;
  backLabel?: string;
  actions?: ReactNode;
  /** Less space around the title, for long forms on small screens. */
  dense?: boolean;
};

export function PageHeader({ title, description, backHref, onBack, backLabel = "Kembali", actions, dense = false }: PageHeaderProps) {
  return (
    <header className={dense ? "flex flex-col gap-0.5 sm:mb-2 sm:gap-2" : "mb-5 flex flex-col gap-2"}>
      {backHref ? (
        <ButtonLink href={backHref} variant="ghost" icon={ArrowLeft} className="-ml-3 self-start">
          {backLabel}
        </ButtonLink>
      ) : (
        onBack && (
          <Button variant="ghost" icon={ArrowLeft} onClick={onBack} className="-ml-3 self-start">
            {backLabel}
          </Button>
        )
      )}
      <h1 className="text-2xl font-bold text-ink [overflow-wrap:anywhere]">{title}</h1>
      {description && <p className="text-base text-ink-soft">{description}</p>}
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}
