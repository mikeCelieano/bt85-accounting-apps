import { addDaysISO, startOfPrevMonthISO } from "@/lib/format";

export type PresetId =
  | "today"
  | "yesterday"
  | "week"
  | "month"
  | "last-month"
  | "quarter"
  | "year"
  | "custom";

export type Period = { from: string; to: string };

export const PRESET_LABELS: Record<PresetId, string> = {
  today: "Hari ini",
  yesterday: "Kemarin",
  week: "7 hari terakhir",
  month: "Bulan ini",
  "last-month": "Bulan lalu",
  quarter: "3 bulan terakhir",
  year: "Tahun ini",
  custom: "Pilih tanggal",
};

export const REPORT_PRESETS: PresetId[] = ["month", "last-month", "week", "quarter", "year", "custom"];

const MAX_PERIOD_DAYS = 400;

const startOfMonth = (iso: string) => `${iso.slice(0, 8)}01`;

function startOfMonthsAgo(iso: string, months: number): string {
  let start = startOfMonth(iso);
  for (let i = 0; i < months; i += 1) start = startOfPrevMonthISO(start);
  return start;
}

export function resolvePreset(preset: PresetId, today: string, custom: Period): Period {
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const day = addDaysISO(today, -1);
      return { from: day, to: day };
    }
    case "week":
      return { from: addDaysISO(today, -6), to: today };
    case "month":
      return { from: startOfMonth(today), to: today };
    case "last-month":
      return { from: startOfPrevMonthISO(today), to: addDaysISO(startOfMonth(today), -1) };
    case "quarter":
      return { from: startOfMonthsAgo(today, 2), to: today };
    case "year":
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case "custom":
      return custom;
  }
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Null when the period can be loaded; otherwise a short Indonesian reason. */
export function periodProblem(period: Period): string | null {
  if (!period.from || !period.to) return "Pilih tanggal mulai dan tanggal akhir.";
  if (period.from > period.to) return "Tanggal mulai tidak boleh setelah tanggal akhir.";
  if (daysBetween(period.from, period.to) > MAX_PERIOD_DAYS) return "Rentang tanggal terlalu panjang. Maksimal 400 hari.";
  return null;
}

const WEEKDAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"] as const;

/** 0 = Minggu, as `Date.getUTCDay`. */
export function weekdayIndex(iso: string): number {
  return new Date(`${iso}T00:00:00Z`).getUTCDay();
}

export function weekdayName(index: number): string {
  return WEEKDAYS[index];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"] as const;

export function monthLabel(iso: string): string {
  return `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
}

export function dayMonth(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}
