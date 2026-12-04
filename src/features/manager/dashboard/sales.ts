import type { SalesPerformanceRow } from "@/lib/api";
import { formatIDR } from "@/lib/format";
import { percent } from "../numbers";

const rateNumber = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });

export const formatRate = (rate: number): string => `${rateNumber.format(rate)}%`;

export const isLinked = (row: SalesPerformanceRow): boolean => row.employee_id !== null;

export const lacksRate = (row: SalesPerformanceRow): boolean => isLinked(row) && row.incentive === null;

export function rateText(row: SalesPerformanceRow): string {
  if (row.rate === null || row.incentive === null) return "–";
  return row.rate_changed ? `${formatRate(row.rate)} (berubah)` : formatRate(row.rate);
}

export function salesTotals(rows: SalesPerformanceRow[]): { amount: number; incentive: number | null } {
  const rated = rows.filter((row) => row.incentive !== null);
  return {
    amount: rows.reduce((total, row) => total + row.amount, 0),
    incentive: rated.length > 0 ? rated.reduce((total, row) => total + (row.incentive ?? 0), 0) : null,
  };
}

/** Without a comparison, a name that sold only in the period before has nothing to show. */
export const comparableRows = (rows: SalesPerformanceRow[], compared: boolean): SalesPerformanceRow[] =>
  compared ? rows : rows.filter((row) => row.amount > 0);

export const salesName = (row: SalesPerformanceRow): string => row.employee_name ?? row.sales_name;

export function salesTakeaway(rows: SalesPerformanceRow[]): string {
  const { amount, incentive } = salesTotals(rows);
  const top = rows[0];
  if (!top || amount <= 0) return "Belum ada Sales TO pada periode ini.";
  const leader = `${salesName(top)} paling tinggi: ${percent(top.amount / amount)}% dari Sales TO (${formatIDR(top.amount)}).`;
  return incentive === null ? leader : `${leader} Total insentif: ${formatIDR(incentive)}.`;
}
