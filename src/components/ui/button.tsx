import Link from "next/link";
import { LoaderCircle, type LucideIcon } from "lucide-react";
import type { ComponentProps, MouseEvent, ReactNode } from "react";
import { cn } from "./cn";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost" | "transfer" | "inflow" | "outflow";
/**
 * `sm` and `md` look compact on quiet buttons (secondary, ghost) and keep a full 44px touch area through `hit-area`;
 * solid buttons stay 44px at `md`. `touch` makes every variant 44px, for a quiet and a solid button side by side.
 * `lg` (48px) is for the one main action of a screen.
 */
export type ButtonSize = "sm" | "md" | "touch" | "lg";

type StyleOptions = { variant?: ButtonVariant; size?: ButtonSize; fullWidth?: boolean };

const VARIANT: Record<ButtonVariant, string> = {
  primary: "border-primary bg-primary text-white hover:border-primary-hover hover:bg-primary-hover",
  secondary: "border-edge bg-surface text-ink hover:bg-sunken",
  danger: "border-bahaya bg-bahaya text-white hover:border-bahaya-hover hover:bg-bahaya-hover",
  ghost: "border-transparent bg-transparent text-primary hover:bg-primary-soft",
  transfer: "border-pindah bg-pindah text-white hover:border-pindah-hover hover:bg-pindah-hover",
  inflow: "border-masuk bg-masuk text-white hover:border-masuk-hover hover:bg-masuk-hover",
  outflow: "border-keluar bg-keluar text-white hover:border-keluar-hover hover:bg-keluar-hover",
};

const QUIET: ReadonlySet<ButtonVariant> = new Set(["secondary", "ghost"]);

const SIZE = {
  sm: { quiet: "hit-area min-h-[2.25rem] px-[10px] py-0.5", solid: "hit-area min-h-control px-[14px] py-0.5" },
  md: { quiet: "hit-area min-h-control px-[12px] py-0.5", solid: "min-h-target px-[16px] py-1" },
  touch: { quiet: "min-h-target px-[14px] py-1", solid: "min-h-target px-[16px] py-1" },
  lg: { quiet: "min-h-target-lg px-[20px] py-2 text-lg", solid: "min-h-target-lg px-[20px] py-2 text-lg" },
} satisfies Record<ButtonSize, { quiet: string; solid: string }>;

export function buttonClasses({ variant = "primary", size = "md", fullWidth = false }: StyleOptions = {}): string {
  return cn(
    "inline-flex max-w-full items-center justify-center gap-1.5 rounded-control border text-center font-bold leading-tight",
    "transition-colors duration-150 select-none",
    "aria-disabled:cursor-not-allowed aria-disabled:border-line aria-disabled:bg-sunken aria-disabled:text-placeholder",
    "disabled:cursor-not-allowed disabled:border-line disabled:bg-sunken disabled:text-placeholder",
    VARIANT[variant],
    SIZE[size][QUIET.has(variant) ? "quiet" : "solid"],
    fullWidth && "w-full",
  );
}

type ButtonProps = Omit<ComponentProps<"button">, "children"> &
  StyleOptions & {
    children: ReactNode;
    icon?: LucideIcon;
    loading?: boolean;
    loadingLabel?: string;
  };

export function Button({
  variant,
  size,
  fullWidth,
  icon: Icon,
  loading = false,
  loadingLabel = "Menyimpan…",
  type = "button",
  className,
  children,
  onClick,
  ...rest
}: ButtonProps) {
  // aria-disabled keeps keyboard focus on the button while it works, so the click is blocked by hand.
  const block = (event: MouseEvent<HTMLButtonElement>) => {
    if (loading || rest["aria-disabled"] === true || rest["aria-disabled"] === "true") {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };

  const busy = loading || undefined;

  return (
    <button
      {...rest}
      type={type}
      aria-busy={busy}
      aria-disabled={busy ?? rest["aria-disabled"]}
      onClick={block}
      className={cn(buttonClasses({ variant, size, fullWidth }), className)}
    >
      {loading ? (
        <>
          <LoaderCircle aria-hidden className="size-5 shrink-0 animate-spin" />
          <span>{loadingLabel}</span>
        </>
      ) : (
        <>
          {Icon && <Icon aria-hidden className="size-5 shrink-0" />}
          <span>{children}</span>
        </>
      )}
    </button>
  );
}

type ButtonLinkProps = Omit<ComponentProps<typeof Link>, "children"> &
  StyleOptions & { children: ReactNode; icon?: LucideIcon };

export function ButtonLink({ variant, size, fullWidth, icon: Icon, className, children, ...rest }: ButtonLinkProps) {
  return (
    <Link {...rest} className={cn(buttonClasses({ variant, size, fullWidth }), className)}>
      {Icon && <Icon aria-hidden className="size-5 shrink-0" />}
      <span>{children}</span>
    </Link>
  );
}
