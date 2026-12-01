import type { SeriesPoint } from "@/lib/api";
import { addDaysISO, formatDate, formatDateLong } from "@/lib/format";
import { dayMonth, monthLabel, weekdayIndex, weekdayName } from "../period";
import type { TrendPoint } from "./charts";

export type Granularity = "hari" | "minggu" | "bulan";

const DAILY_LIMIT = 45;
const WEEKLY_LIMIT = 183;

function weekStart(date: string): string {
  return addDaysISO(date, -((weekdayIndex(date) + 6) % 7));
}

/** Daily bars for up to 45 days, weekly up to about six months, monthly beyond that. */
export function trendPoints(series: SeriesPoint[]): { granularity: Granularity; points: TrendPoint[] } {
  const granularity: Granularity = series.length <= DAILY_LIMIT ? "hari" : series.length <= WEEKLY_LIMIT ? "minggu" : "bulan";
  if (granularity === "hari") {
    return {
      granularity,
      points: series.map((day) => ({
        key: day.date,
        label: dayMonth(day.date),
        title: formatDateLong(day.date),
        revenue: day.revenue,
        net_profit: day.net_profit,
      })),
    };
  }

  const buckets = new Map<string, TrendPoint>();
  for (const day of series) {
    const start = granularity === "minggu" ? weekStart(day.date) : `${day.date.slice(0, 8)}01`;
    const bucket = buckets.get(start) ?? {
      key: start,
      label: granularity === "minggu" ? dayMonth(start) : monthLabel(start),
      title: granularity === "minggu" ? `Minggu ${formatDate(start)} sampai ${formatDate(addDaysISO(start, 6))}` : monthLabel(start),
      revenue: 0,
      net_profit: 0,
    };
    bucket.revenue += day.revenue;
    bucket.net_profit += day.net_profit;
    buckets.set(start, bucket);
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
