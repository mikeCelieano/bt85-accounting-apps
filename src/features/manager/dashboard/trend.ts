import type { SeriesPoint } from "@/lib/api";
import { addDaysISO, formatDate, formatDateLong } from "@/lib/format";
import { dayMonth, daysBetween, monthLabel, weekdayIndex, weekdayName } from "../period";
import type { TrendPoint } from "./charts";

export type Granularity = "hari" | "minggu" | "bulan";

const DAILY_LIMIT = 45;
const WEEKLY_LIMIT = 183;

function weekStart(date: string): string {
  return addDaysISO(date, -((weekdayIndex(date) + 6) % 7));
}

function granularityFor(days: number): Granularity {
  return days <= DAILY_LIMIT ? "hari" : days <= WEEKLY_LIMIT ? "minggu" : "bulan";
}

function bucketOf(date: string, granularity: Granularity): { key: string; label: string; title: string } {
  if (granularity === "hari") return { key: date, label: dayMonth(date), title: formatDateLong(date) };
  if (granularity === "minggu") {
    const start = weekStart(date);
    return { key: start, label: dayMonth(start), title: `Minggu ${formatDate(start)} sampai ${formatDate(addDaysISO(start, 6))}` };
  }
  const start = `${date.slice(0, 8)}01`;
  return { key: start, label: monthLabel(start), title: monthLabel(start) };
}

/** Daily bars for up to 45 days, weekly up to about six months, monthly beyond that. */
export function trendPoints(series: SeriesPoint[]): { granularity: Granularity; points: TrendPoint[] } {
  const granularity = granularityFor(series.length);
  const buckets = new Map<string, TrendPoint>();
  for (const day of series) {
    const slot = bucketOf(day.date, granularity);
    const bucket = buckets.get(slot.key) ?? { ...slot, revenue: 0, net_profit: 0 };
    bucket.revenue += day.revenue;
    bucket.net_profit += day.net_profit;
    buckets.set(slot.key, bucket);
  }
  return { granularity, points: [...buckets.values()] };
}

export type FocusDay = { date: string; amount: number; count: number };
export type FocusPoint = { key: string; label: string; title: string; amount: number; count: number };

/** The days of one selection in the same bars as Tren; days and weeks without entries stay as empty bars. */
export function focusPoints(daily: FocusDay[], from: string, to: string): { granularity: Granularity; points: FocusPoint[] } {
  const granularity = granularityFor(daysBetween(from, to) + 1);
  const buckets = new Map<string, FocusPoint>();
  for (let date = from; date <= to; date = addDaysISO(date, 1)) {
    const slot = bucketOf(date, granularity);
    if (!buckets.has(slot.key)) buckets.set(slot.key, { ...slot, amount: 0, count: 0 });
  }
  for (const day of daily) {
    const bucket = buckets.get(bucketOf(day.date, granularity).key);
    if (!bucket) continue;
    bucket.amount += day.amount;
    bucket.count += day.count;
  }
  return { granularity, points: [...buckets.values()] };
}

const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];

/** Average revenue for each weekday over the days of the period, Monday first. */
export function weekdayAverages(series: SeriesPoint[]): { index: number; name: string; average: number }[] {
  return MONDAY_FIRST.map((index) => {
    const days = series.filter((day) => weekdayIndex(day.date) === index);
    const total = days.reduce((sum, day) => sum + day.revenue, 0);
    return { index, name: weekdayName(index), average: days.length > 0 ? Math.round(total / days.length) : 0 };
  });
}
