import { formatIDR } from "@/lib/format";

const oneDecimal = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
const fixedDecimal = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** 34,6% for 0.3456; a dash when there is no ratio. */
export function formatRatio(ratio: number | null): string {
  return ratio === null ? "-" : `${fixedDecimal.format(ratio * 100)}%`;
}

/** Axis labels: 15 jt, 250 rb, 1,2 miliar. Tooltips and tables always use the full amount. */
export function shortIDR(value: number): string {
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${sign}${oneDecimal.format(abs / 1_000_000_000)} miliar`;
  if (abs >= 1_000_000) return `${sign}${oneDecimal.format(abs / 1_000_000)} jt`;
  if (abs >= 1_000) return `${sign}${oneDecimal.format(abs / 1_000)} rb`;
  return `${sign}${abs}`;
}

/** 12, 12,5 or 0,4: one decimal only when the figure is small. */
export function percent(ratio: number): string {
  const value = ratio * 100;
  return Math.abs(value) < 10 ? oneDecimal.format(value) : String(Math.round(value));
}

/** Whole-percent change, capped so a tiny base never prints 7084%. */
export function percentChange(ratioChange: number): string {
  const value = Math.abs(ratioChange) * 100;
  return value > 999 ? "lebih dari 999%" : `${percent(Math.abs(ratioChange))}%`;
}

export type Direction = "up" | "down" | "same" | "none";
export type Change = { direction: Direction; text: string };

const SAME = "sama dengan periode sebelumnya";

/** Words for how `current` compares with `previous`: an arrow and a word, never colour alone. */
export function describeChange(current: number, previous: number): Change {
  if (current === previous) return { direction: "same", text: SAME };
  if (previous === 0) return { direction: "none", text: "belum ada pembanding dari periode sebelumnya" };

  const direction: Direction = current > previous ? "up" : "down";
  const word = direction === "up" ? "naik" : "turun";
  if (previous < 0) {
    return { direction, text: `${word} ${formatIDR(Math.abs(current - previous))} dari periode sebelumnya` };
  }
  const pct = (Math.abs(current - previous) / previous) * 100;
  if (pct < 0.5) return { direction: "same", text: SAME };
  if (pct > 999) return { direction, text: `${word} lebih dari 999% dari periode sebelumnya` };
  return { direction, text: `${word} ${Math.round(pct)}% dari periode sebelumnya` };
}

export function ratio(part: number, whole: number): number | null {
  return whole > 0 ? part / whole : null;
}
