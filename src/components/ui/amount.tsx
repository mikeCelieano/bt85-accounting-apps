import type { ReactNode } from "react";
import { formatIDR } from "@/lib/format";
import { cn } from "./cn";

type AmountKind = "masuk" | "keluar" | "pindah";
type AmountSize = "sm" | "md" | "lg" | "xl";

export type AmountProps = {
  value: number | bigint;
  /** Adds a sign, a colour and a visible word, so the meaning never rests on colour alone. */
  kind?: AmountKind;
  size?: AmountSize;
  showKind?: boolean;
  /** Replaces the default sign of the kind, e.g. a transfer that arrives in the kas being viewed. */
  sign?: "+" | "−" | "";
  /** Replaces the default word of the kind, e.g. "Transfer masuk". */
  word?: string;
  className?: string;
};

const KIND: Record<AmountKind, { word: string; sign: string; color: string }> = {
  masuk: { word: "Pemasukan", sign: "+", color: "text-masuk" },
  keluar: { word: "Pengeluaran", sign: "−", color: "text-keluar" },
  pindah: { word: "Transfer", sign: "", color: "text-pindah" },
};

const SIZE: Record<AmountSize, string> = {
  sm: "text-base",
  md: "text-lg",
  lg: "text-3xl",
  xl: "text-4xl",
};

// Large amounts may wrap at 200% text; allow it only after "IDR " and the thousands commas, never inside a digit group.
function breakAtGroups(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let chunk = "";
  for (const char of text) {
    chunk += char;
    if (char === "," || char === " ") {
      parts.push(chunk, <wbr key={parts.length} />);
      chunk = "";
    }
  }
  if (chunk) parts.push(chunk);
  return parts;
}

export function Amount({ value, kind, size = "md", showKind = true, sign, word, className }: AmountProps) {
  const meta = kind ? KIND[kind] : null;
  const shown = meta ? formatIDR(value < 0 ? -value : value) : formatIDR(value);

  return (
    <span className={cn("inline-flex flex-col", className)}>
      {meta && showKind && <span className={cn("text-base font-bold", meta.color)}>{word ?? meta.word}</span>}
      <span className={cn("font-bold tabular-nums", SIZE[size], meta ? meta.color : "text-ink")}>
        {meta && (sign ?? meta.sign)}
        {breakAtGroups(shown)}
      </span>
    </span>
  );
}
