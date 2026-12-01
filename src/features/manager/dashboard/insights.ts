import type { Dashboard, Kpis } from "@/lib/api";
import { formatDateLong, formatIDR } from "@/lib/format";
import { percent, percentChange, ratio } from "../numbers";

export type Insight = { id: string; text: string };

export function netMargin(kpis: Kpis): number | null {
  return ratio(kpis.net_profit, kpis.revenue);
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

function biggestChange(current: Kpis, previous: Kpis): Insight | null {
  const candidates = [
    { label: "Pendapatan", now: current.revenue, before: previous.revenue },
    { label: "HPP (Pembelian)", now: current.cogs, before: previous.cogs },
    { label: "Biaya Operasional", now: current.opex, before: previous.opex },
    { label: "Laba Bersih", now: current.net_profit, before: previous.net_profit },
  ]
    .filter((item) => item.before > 0)
    .map((item) => ({ ...item, change: (item.now - item.before) / item.before }));
  const top = candidates.sort((a, b) => Math.abs(b.change) - Math.abs(a.change))[0];
  if (!top || Math.abs(top.change) < 0.05) return null;
  const word = top.change > 0 ? "naik" : "turun";
  return {
    id: "change",
    text: `${top.label} ${word} ${percentChange(top.change)} dibanding periode sebelumnya, dari ${formatIDR(top.before)} menjadi ${formatIDR(top.now)}.`,
  };
}

function bestDay(dashboard: Dashboard): Insight | null {
  if (dashboard.series.length < 2) return null;
  const best = dashboard.series.reduce((top, day) => (day.revenue > top.revenue ? day : top), dashboard.series[0]);
  if (best.revenue <= 0) return null;
  return { id: "best-day", text: `Hari terbaik: ${formatDateLong(best.date)}, Pendapatan ${formatIDR(best.revenue)}.` };
}

function salesDependence(dashboard: Dashboard): Insight | null {
  const { sales_by: sales } = dashboard.breakdowns;
  const salesTotal = sum(sales.map((item) => item.amount));
  const share = ratio(salesTotal, dashboard.kpis.current.revenue);
  if (share === null || salesTotal <= 0) return null;
  const top = sales[0];
  const topShare = ratio(top.amount, salesTotal) ?? 0;
  const base = `Sales TO menyumbang ${percent(share)}% dari Pendapatan.`;
  if (topShare >= 0.6) {
    const who = sales.length === 1 ? `Hanya ada satu sales, yaitu ${top.name}.` : `${percent(topShare)}% Sales TO berasal dari satu orang, ${top.name}.`;
    return { id: "sales", text: `${base} ${who} Pendapatan sangat bergantung pada satu sales.` };
  }
  return { id: "sales", text: base };
}

function opexShare(current: Kpis, previous: Kpis): Insight | null {
  const now = ratio(current.opex, current.revenue);
  if (now === null) return null;
  const before = ratio(previous.opex, previous.revenue);
  if (before === null) return { id: "opex", text: `Biaya operasional ${percent(now)}% dari Pendapatan.` };
  const gap = (now - before) * 100;
  if (Math.abs(gap) < 1) {
    return { id: "opex", text: `Biaya operasional ${percent(now)}% dari Pendapatan, stabil dibanding periode sebelumnya.` };
  }
  return {
    id: "opex",
    text: `Biaya operasional ${percent(now)}% dari Pendapatan, ${gap > 0 ? "naik" : "turun"} dari ${percent(before)}% pada periode sebelumnya.`,
  };
}

function inOutShare(dashboard: Dashboard): Insight | null {
  const inOut = sum(dashboard.breakdowns.inflow_by_subcategory.filter((item) => item.code === "IN_OUT").map((item) => item.amount));
  const share = ratio(inOut, dashboard.kpis.current.revenue);
  if (share === null || inOut <= 0) return null;
  return {
    id: "in-out",
    text: `Transaksi In-Out ${percent(share)}% dari Pendapatan: uang hasil jualan yang langsung dipakai sebelum dihitung.`,
  };
}

/** Plain-language takeaways, at most five, strongest first. */
export function buildInsights(dashboard: Dashboard): Insight[] {
  const { current, previous } = dashboard.kpis;
  return [
    biggestChange(current, previous),
    salesDependence(dashboard),
    opexShare(current, previous),
    bestDay(dashboard),
    inOutShare(dashboard),
  ].filter((item): item is Insight => item !== null);
}
