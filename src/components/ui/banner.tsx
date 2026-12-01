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
  /** Tighter padding and spacing for notices that sit above every page, so they take less of a phone screen. */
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
    <div
      role={urgent ? "alert" : "status"}
      className={cn(
        "flex items-start rounded-card border",
        compact ? "gap-2 px-[10px] pb-[3px] pt-[6px] sm:gap-[12px] sm:p-[10px]" : "gap-[12px] p-[12px]",
        box,
        className,
      )}
    >
      <Icon aria-hidden className={cn("size-5 shrink-0", compact ? "mt-[3px]" : "mt-0.5", accent)} />
      <div className={cn("flex min-w-0 flex-1 flex-col [overflow-wrap:anywhere]", compact ? "gap-0.5 sm:gap-1" : "gap-1.5")}>
        {title && <p className={cn("text-base font-bold", accent)}>{title}</p>}
        {children && <div className={cn("text-base text-ink", compact && "leading-snug")}>{children}</div>}
        {(action || dismiss) && (
          <div className={cn("flex flex-wrap", compact ? "gap-x-2 gap-y-0 sm:gap-y-1" : "gap-2")}>
            {action &&
              (action.href ? (
                <ButtonLink href={action.href} variant="secondary">
                  {action.label}
                </ButtonLink>
              ) : (
                <Button variant="secondary" loading={action.loading} onClick={action.onClick}>
                  {action.label}
                </Button>
              ))}
            {dismiss && (
              <Button variant="ghost" onClick={dismiss.onClick}>
                {dismiss.label}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
