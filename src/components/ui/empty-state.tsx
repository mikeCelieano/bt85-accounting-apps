import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";

export type EmptyStateProps = {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
};

export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center gap-2 rounded-card border border-line bg-surface px-[16px] py-6 text-center", className)}>
      {Icon && <Icon aria-hidden className="size-6 text-ink-soft" />}
      <h2 className="text-lg font-bold leading-snug text-ink">{title}</h2>
      {description && <p className="max-w-prose text-base text-ink-soft">{description}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
