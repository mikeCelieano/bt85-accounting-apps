import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";

export type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger" | "masuk" | "keluar" | "pindah";

const BADGE: Record<BadgeTone, string> = {
  neutral: "border-edge bg-sunken text-ink",
  info: "border-primary bg-primary-soft text-primary",
  success: "border-masuk-edge bg-masuk-soft text-masuk",
  warning: "border-peringatan-edge bg-peringatan-soft text-peringatan",
  danger: "border-bahaya-edge bg-bahaya-soft text-bahaya",
  masuk: "border-masuk-edge bg-masuk-soft text-masuk",
  keluar: "border-keluar-edge bg-keluar-soft text-keluar",
  pindah: "border-pindah-edge bg-pindah-soft text-pindah",
};

export function Badge({ tone = "neutral", children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-box border px-[6px] text-base font-bold leading-[1.375]", BADGE[tone])}>
      {children}
    </span>
  );
}

export type ToneKind = "in" | "out" | "transfer";

const TONE_TAG: Record<ToneKind, { tone: BadgeTone; icon: LucideIcon; word: string }> = {
  in: { tone: "masuk", icon: ArrowDownToLine, word: "Pemasukan" },
  out: { tone: "keluar", icon: ArrowUpFromLine, word: "Pengeluaran" },
  transfer: { tone: "pindah", icon: ArrowLeftRight, word: "Transfer" },
};

/** The kind of a transaction as icon plus word, so a row tint is never the only signal. */
export function ToneTag({ kind, label }: { kind: ToneKind; label?: string }) {
  const { tone, icon: Icon, word } = TONE_TAG[kind];
  return (
    <Badge tone={tone}>
      <Icon aria-hidden className="size-4 shrink-0" />
      {label ?? word}
    </Badge>
  );
}
