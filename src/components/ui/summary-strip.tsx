import type { ReactNode } from "react";
import { formatIDR } from "@/lib/format";
import { cn } from "./cn";

type StatTone = "neutral" | "in" | "out" | "transfer";

const TONE: Record<StatTone, string> = {
  neutral: "text-ink",
  in: "text-masuk",
  out: "text-keluar",
  transfer: "text-pindah",
};

export type StatTileProps = {
  label: string;
  /** Pass `amount` for money so it is always formatted the same way; use `value` for counts and text. */
  amount?: number | bigint;
  value?: ReactNode;
  tone?: StatTone;
  hint?: ReactNode;
  size?: "md" | "lg";
};

export function StatTile({ label, amount, value, tone = "neutral", hint, size = "md" }: StatTileProps) {
  const shown = amount !== undefined ? formatIDR(amount) : value;
  return (
    <div className="flex min-w-0 flex-col px-3 py-2">
      <dt className="text-base text-ink-soft">{label}</dt>
      <dd className={cn("font-bold tabular-nums [overflow-wrap:anywhere]", size === "lg" ? "text-2xl" : "text-lg", TONE[tone])}>{shown}</dd>
      {hint && <dd className="text-base text-ink-soft">{hint}</dd>}
    </div>
  );
}

/** Labelled figures in one bordered strip with hairline dividers; give it `StatTile` children. */
export function SummaryStrip({ children, label, className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    // The inner grid is pulled 1px past the box and clipped, so each tile's own right and bottom hairline shows only between tiles.
    <div className={cn("overflow-hidden rounded-card border border-line bg-surface", className)}>
      <dl
        aria-label={label}
        className="-mb-px -mr-px grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] [&>div]:border-b [&>div]:border-r [&>div]:border-line"
      >
        {children}
      </dl>
    </div>
  );
}
