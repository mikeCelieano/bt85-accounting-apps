"use client";

import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, type LucideIcon } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { Button, cn } from "@/components/ui";
import type { EntryKind } from "@/lib/api";

type Action = { kind: EntryKind; short: string; full: string; icon: LucideIcon; solid: string };

const ACTIONS: Action[] = [
  {
    kind: "inflow",
    short: "Pemasukan",
    full: "Catat Pemasukan",
    icon: ArrowDownToLine,
    solid: "border-masuk bg-masuk text-white hover:border-masuk-hover hover:bg-masuk-hover",
  },
  {
    kind: "outflow",
    short: "Pengeluaran",
    full: "Catat Pengeluaran",
    icon: ArrowUpFromLine,
    solid: "border-keluar bg-keluar text-white hover:border-keluar-hover hover:bg-keluar-hover",
  },
  {
    kind: "transfer",
    short: "Transfer",
    full: "Transfer",
    icon: ArrowLeftRight,
    solid: "border-pindah bg-pindah text-white hover:border-pindah-hover hover:bg-pindah-hover",
  },
];

type Props = {
  onOpen: (kind: EntryKind) => void;
};

/** The three entry buttons in a row (wrapping when the toolbar is narrow); used on wide screens and when text is enlarged on a phone. */
export function InlineEntryActions({ onOpen }: Props) {
  const order = [ACTIONS[2], ACTIONS[0], ACTIONS[1]];
  return (
    <div className="flex flex-wrap gap-2">
      {order.map((action) => (
        <Button
          key={action.kind}
          variant={action.kind}
          size="lg"
          icon={action.icon}
          className="max-sm:flex-1"
          onClick={() => onOpen(action.kind)}
        >
          {action.full}
        </Button>
      ))}
    </div>
  );
}

type BarProps = Props & {
  /** False when a label would not fit on one line, so the page falls back to the inline buttons. */
  onFit: (fits: boolean) => void;
  onHeight: (height: number) => void;
};

/** A bar fixed to the bottom of a phone screen. Shortened labels; the full words stay in the accessible name. */
export function BottomEntryActions({ onOpen, onFit, onHeight }: BarProps) {
  const barRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const measure = () => {
      onFit([...bar.querySelectorAll("button")].every((button) => button.scrollWidth <= button.clientWidth + 1));
      onHeight(bar.offsetHeight);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => {
      observer.disconnect();
      onHeight(0);
    };
  }, [onFit, onHeight]);

  return (
    <div
      ref={barRef}
      data-bottom-bar
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[max(8px,env(safe-area-inset-bottom))] pl-[max(12px,env(safe-area-inset-left))] pr-[max(12px,env(safe-area-inset-right))] pt-2 shadow-[0_-2px_8px_rgb(15_23_42/0.1)]"
    >
      <div className="mx-auto grid max-w-3xl grid-cols-3 gap-2">
        {ACTIONS.map((action) => (
          <button
            key={action.kind}
            type="button"
            aria-label={action.full}
            onClick={() => onOpen(action.kind)}
            className={cn(
              "flex min-h-[3.5rem] min-w-0 flex-col items-center justify-center gap-0.5 rounded-control border px-1 py-1.5 text-base font-bold transition-colors duration-150 select-none",
              action.solid,
            )}
          >
            <action.icon aria-hidden className="size-5 shrink-0" />
            <span className="whitespace-nowrap">{action.short}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
