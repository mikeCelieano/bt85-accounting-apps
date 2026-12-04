import { formatDateSafe } from "@/lib/format";

export type Period = { from: string; to: string };

export type PeriodMode = "month" | "year" | "custom";

export type PeriodSelection = { mode: PeriodMode; year: number; month: number; custom: Period };

export const PERIOD_MODES: { value: PeriodMode; label: string }[] = [
  { value: "month", label: "Per bulan" },
  { value: "year", label: "Per tahun" },
  { value: "custom", label: "Pilih tanggal" },
];

/** The first year with recorded entries. */
export const FIRST_YEAR = 2026;

const MAX_PERIOD_DAYS = 400;

const pad = (value: number, width = 2) => String(value).padStart(width, "0");
const isoDate = (year: number, month: number, day: number) => `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const calendarMonth = (year: number, month: number): Period => ({ from: isoDate(year, month, 1), to: isoDate(year, month, daysInMonth(year, month)) });
const calendarYear = (year: number): Period => ({ from: isoDate(year, 1, 1), to: isoDate(year, 12, 31) });
const upTo = (period: Period, today: string): Period => ({ from: period.from, to: period.to < today ? period.to : today });

const yearOfDate = (date: string) => Number(date.slice(0, 4));
const monthOfDate = (date: string) => Number(date.slice(5, 7));

export function initialSelection(today: string): PeriodSelection {
  return { mode: "month", year: yearOfDate(today), month: monthOfDate(today), custom: { from: today, to: today } };
}

/** The period on screen: a running month or year stops today. */
export function resolvePeriod(selection: PeriodSelection, today: string): Period {
  switch (selection.mode) {
    case "month":
      return upTo(calendarMonth(selection.year, selection.month), today);
    case "year":
      return upTo(calendarYear(selection.year), today);
    case "custom":
      return selection.custom;
  }
}

/** A month or year is always set against the whole calendar month or year before it; a custom range is not compared. */
export function comparisonPeriod(selection: PeriodSelection): Period | null {
  switch (selection.mode) {
    case "month":
      return selection.month === 1 ? calendarMonth(selection.year - 1, 12) : calendarMonth(selection.year, selection.month - 1);
    case "year":
      return calendarYear(selection.year - 1);
    case "custom":
      return null;
  }
}

/** The earliest and latest month the picker offers, `YYYY-MM`. */
export function monthRange(today: string): { min: string; max: string } {
  return { min: `${pad(Math.min(FIRST_YEAR, yearOfDate(today)), 4)}-01`, max: today.slice(0, 7) };
}

export function yearRange(today: string): { min: number; max: number } {
  const current = yearOfDate(today);
  return { min: Math.min(FIRST_YEAR, current), max: current };
}

export const monthValue = (selection: PeriodSelection): string => `${pad(selection.year, 4)}-${pad(selection.month)}`;

const MONTH_VALUE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function selectMode(selection: PeriodSelection, mode: PeriodMode, today: string): PeriodSelection {
  if (mode === "custom" && selection.mode !== "custom") return { ...selection, mode, custom: resolvePeriod(selection, today) };
  return { ...selection, mode };
}

/** Sets year and month together; a month outside what is offered moves to the nearest one inside. */
export function selectMonthValue(selection: PeriodSelection, value: string, today: string): PeriodSelection {
  if (!MONTH_VALUE.test(value)) return selection;
  const { min, max } = monthRange(today);
  const chosen = value < min ? min : value > max ? max : value;
  return { ...selection, year: Number(chosen.slice(0, 4)), month: Number(chosen.slice(5, 7)) };
}

/** A month that does not exist yet in the chosen year moves back to the latest one that does. */
export function selectYear(selection: PeriodSelection, year: number, today: string): PeriodSelection {
  const { min, max } = yearRange(today);
  const chosen = Math.min(Math.max(year, min), max);
  return { ...selection, year: chosen, month: Math.min(selection.month, chosen === max ? monthOfDate(today) : 12) };
}

/** "01/11/2026 sampai 30/11/2026"; a single day is one date. */
export function describePeriod(period: Period): string {
  return period.from === period.to ? formatDateSafe(period.from) : `${formatDateSafe(period.from)} sampai ${formatDateSafe(period.to)}`;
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
