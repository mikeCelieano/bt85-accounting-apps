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

const ONE_ROW = {
  2: "grid-cols-1 @min-[36rem]:grid-cols-2",
  3: "grid-cols-1 @min-[54rem]:grid-cols-3",
} as const;

/**
 * Labelled figures in one bordered strip with hairline dividers; give it `StatTile` children.
 * `wideTiles` (the tile count) keeps big-figure tiles at least 18rem wide: all in one row, or one per line, never a half-empty row.
 */
export function SummaryStrip({ children, label, className, wideTiles }: { children: ReactNode; label?: string; className?: string; wideTiles?: 2 | 3 }) {
  return (
    // The inner grid is pulled 1px past the box and clipped, so each tile's own right and bottom hairline shows only between tiles.
    <div className={cn("overflow-hidden rounded-card border border-line bg-surface", wideTiles && "@container", className)}>
      <dl
        aria-label={label}
        className={cn(
          "-mb-px -mr-px grid [&>div]:border-b [&>div]:border-r [&>div]:border-line",
          wideTiles ? ONE_ROW[wideTiles] : "grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))]",
        )}
      >
        {children}
      </dl>
    </div>
  );
}
