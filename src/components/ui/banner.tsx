import { CircleCheck, Info, OctagonAlert, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button, ButtonLink } from "./button";
import { cn } from "./cn";

export type BannerTone = "info" | "success" | "warning" | "danger";

type BannerAction = {
  label: string;
  href?: string;
  onClick?: () => void;
  loading?: boolean;
};

export type BannerProps = {
  tone?: BannerTone;
  title?: string;
  children?: ReactNode;
  action?: BannerAction;
  /** A quiet second button for messages the user may put away, such as "Nanti saja". */
  dismiss?: { label: string; onClick: () => void };
  className?: string;
  /** A little less padding, for notices that sit above every page. */
  compact?: boolean;
};

const TONES: Record<BannerTone, { icon: LucideIcon; box: string; accent: string }> = {
  info: { icon: Info, box: "border-primary bg-primary-soft", accent: "text-primary" },
  success: { icon: CircleCheck, box: "border-masuk-edge bg-masuk-soft", accent: "text-masuk" },
  warning: { icon: TriangleAlert, box: "border-peringatan-edge bg-peringatan-soft", accent: "text-peringatan" },
  danger: { icon: OctagonAlert, box: "border-bahaya-edge bg-bahaya-soft", accent: "text-bahaya" },
};

export function Banner({ tone = "info", title, children, action, dismiss, className, compact = false }: BannerProps) {
  const { icon: Icon, box, accent } = TONES[tone];
  const urgent = tone === "danger" || tone === "warning";

  return (
    <div role={urgent ? "alert" : "status"} className={cn("flex items-start gap-2.5 rounded-card border px-3", compact ? "py-1.5" : "py-2", box, className)}>
      <Icon aria-hidden className={cn("size-5 shrink-0", compact ? "mt-[3px]" : "mt-[2px]", accent)} />
      <div className="flex min-w-0 flex-1 flex-col gap-1 [overflow-wrap:anywhere] sm:flex-row sm:items-center sm:gap-x-4">
        <div className="flex min-w-0 flex-1 flex-col">
          {title && <p className={cn("text-base font-bold leading-snug", accent)}>{title}</p>}
          {children && <div className="text-base leading-snug text-ink">{children}</div>}
        </div>
        {(action || dismiss) && (
          <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-0.5 sm:justify-end">
            {action &&
              (action.href ? (
                <ButtonLink href={action.href} variant="secondary" size="sm">
                  {action.label}
                </ButtonLink>
              ) : (
                <Button variant="secondary" size="sm" loading={action.loading} onClick={action.onClick}>
                  {action.label}
                </Button>
              ))}
            {dismiss && (
              <Button variant="ghost" size="sm" onClick={dismiss.onClick}>
                {dismiss.label}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
