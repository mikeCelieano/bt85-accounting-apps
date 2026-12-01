import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { buttonClasses, type ButtonVariant } from "./button";
import { cn } from "./cn";

type Shared = {
  icon: LucideIcon;
  /** Always the accessible name; shown as text unless `showLabel` is false. */
  label: string;
  /** Hide the text only inside dense table cells, where the tooltip and aria-label take over. */
  showLabel?: boolean;
  /** Shorter visible words for tight cells; `label` stays the accessible name. */
  text?: string;
  variant?: Extract<ButtonVariant, "secondary" | "ghost">;
  tooltip?: "top" | "left";
};

const TOOLTIP: Record<NonNullable<Shared["tooltip"]>, string> = {
  top: "bottom-full left-1/2 mb-1 -translate-x-1/2",
  left: "right-full top-1/2 mr-1 -translate-y-1/2",
};

function classes({ variant = "ghost", showLabel = true }: Pick<Shared, "variant" | "showLabel">, className?: string) {
  return cn(
    buttonClasses({ variant }),
    "group/tip relative",
    showLabel ? "" : "min-w-target px-0",
    className,
  );
}

function Content({ icon: Icon, label, text, showLabel = true, tooltip = "top" }: Shared) {
  return (
    <>
      <Icon aria-hidden className="size-5 shrink-0" />
      {showLabel ? (
        <span>{text ?? label}</span>
      ) : (
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute z-20 hidden whitespace-nowrap rounded-box bg-ink px-2 py-1 text-base font-semibold text-white shadow-card",
            "group-hover/tip:block group-focus-visible/tip:block",
            TOOLTIP[tooltip],
          )}
        >
          {label}
        </span>
      )}
    </>
  );
}

export type IconButtonProps = Omit<ComponentProps<"button">, "children" | "aria-label"> & Shared;

export function IconButton({ icon, label, text, showLabel = true, variant, tooltip, type = "button", className, ...rest }: IconButtonProps) {
  return (
    <button {...rest} type={type} aria-label={showLabel && !text ? undefined : label} className={classes({ variant, showLabel }, className)}>
      <Content icon={icon} label={label} text={text} showLabel={showLabel} tooltip={tooltip} />
    </button>
  );
}

export type IconButtonLinkProps = Omit<ComponentProps<typeof Link>, "children" | "aria-label"> & Shared;

export function IconButtonLink({ icon, label, text, showLabel = true, variant, tooltip, className, ...rest }: IconButtonLinkProps) {
  return (
    <Link {...rest} aria-label={showLabel && !text ? undefined : label} className={classes({ variant, showLabel }, className)}>
      <Content icon={icon} label={label} text={text} showLabel={showLabel} tooltip={tooltip} />
    </Link>
  );
}
