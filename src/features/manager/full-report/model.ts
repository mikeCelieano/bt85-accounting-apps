import type { BreakdownRow, Breakdowns, Dashboard, DateRange, ItemTotal, Kpis, ReportData, ReportOutflow, SalesPerformanceRow } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { comparableRows, isLinked, lacksRate } from "../dashboard/sales";

export const REPORT_TITLE = "Laporan Keuangan BT85";

/**
 * `dashboard` is the same period read for the Dasbor: it carries the incentives and the breakdown with the period before.
 * `comparison` is that period before, or null when the period is not compared and the files leave the comparison out.
 */
export type FullReportInput = { report: ReportData; dashboard: Dashboard; comparison: DateRange | null; generatedAt: Date; author: string };

export const periodText = (report: ReportData) => `Periode: ${formatDate(report.period.from)} sampai ${formatDate(report.period.to)}`;

export const comparisonText = (comparison: DateRange) => `Dibandingkan dengan: ${formatDate(comparison.from)} sampai ${formatDate(comparison.to)}`;

export const salesPerformance = ({ dashboard, comparison }: FullReportInput): SalesPerformanceRow[] => comparableRows(dashboard.sales_performance ?? [], comparison !== null);

export type SummaryRow = { label: string; value: number | null; kind: "money" | "ratio"; strong?: boolean };

export function summaryRows(kpis: Kpis): SummaryRow[] {
  const netMargin = kpis.revenue > 0 ? kpis.net_profit / kpis.revenue : null;
  return [
    { label: "Pendapatan", value: kpis.revenue, kind: "money", strong: true },
    { label: "HPP (Pembelian)", value: kpis.cogs, kind: "money" },
    { label: "Laba Kotor", value: kpis.gross_profit, kind: "money", strong: true },
    { label: "Margin Laba Kotor", value: kpis.gross_margin, kind: "ratio" },
    { label: "Biaya Operasional", value: kpis.opex, kind: "money" },
    { label: "Pemasukan lain", value: kpis.other_income, kind: "money" },
    { label: "Pengeluaran lain", value: kpis.other_expense, kind: "money" },
    { label: "Laba Bersih", value: kpis.net_profit, kind: "money", strong: true },
    { label: "Margin Laba Bersih", value: netMargin, kind: "ratio" },
    { label: "Arus kas bersih (masuk dikurangi keluar)", value: kpis.net_cash_flow, kind: "money" },
  ];
}

export type ShareRow = { name: string; amount: number; share: number | null };

const shareOf = (amount: number, total: number) => (total > 0 ? amount / total : null);

/** Revenue by rincian; Sales TO is one line here and itemised per salesperson in its own table. */
export function revenueSources(breakdowns: Breakdowns, revenue: number): ShareRow[] {
  return breakdowns.inflow_by_category
    .filter((category) => category.report_group === "revenue")
    .flatMap((category) =>
      category.code === "SALES_TO"
        ? [{ name: "Sales TO (total)", amount: category.amount }]
        : breakdowns.inflow_by_subcategory.filter((item) => item.category_id === category.category_id).map((item) => ({ name: item.name, amount: item.amount })),
    )
    .sort((a, b) => b.amount - a.amount)
    .map((item) => ({ ...item, share: shareOf(item.amount, revenue) }));
}

export function salesRows(breakdowns: Breakdowns): { rows: ShareRow[]; total: number } {
  const total = breakdowns.sales_by.reduce((sum, item) => sum + item.amount, 0);
  return { rows: breakdowns.sales_by.map((item) => ({ name: item.name, amount: item.amount, share: shareOf(item.amount, total) })), total };
}

export type ExpenseLine = { category: string; detail: string | null; amount: number; share: number | null };

/** Every category line is followed by its rincian lines. */
export function expenseLines(breakdowns: Breakdowns, totalOutflow: number): ExpenseLine[] {
  return breakdowns.outflow_by_category.flatMap((category) => [
    { category: category.name, detail: null, amount: category.amount, share: shareOf(category.amount, totalOutflow) },
    ...breakdowns.outflow_by_subcategory
      .filter((item) => item.category_id === category.category_id)
      .map((item) => ({ category: category.name, detail: item.name, amount: item.amount, share: shareOf(item.amount, totalOutflow) })),
  ]);
}

export function changeCell(current: number, previous: number): number | "Baru" | "-" {
  if (current === 0 && previous === 0) return "-";
  if (previous === 0) return "Baru";
  return (current - previous) / previous;
}

export type SalesSheetRow = {
  employee: string;
  salesName: string;
  amount: number;
  previous: number;
  change: number | "Baru" | "-";
  share: number | null;
  rate: number | null;
  incentive: number | null;
  note: string;
};

function salesNote(row: SalesPerformanceRow): string {
  if (!isLinked(row)) return "Belum dihubungkan ke karyawan";
  if (lacksRate(row)) return "Rate belum diisi";
  return row.rate_changed ? "Rate berubah di periode ini; insentif memakai rate di tanggal tiap catatan" : "";
}

export function salesIncentiveRows(rows: SalesPerformanceRow[]): { rows: SalesSheetRow[]; amount: number; previous: number; incentive: number | null } {
  const amount = rows.reduce((sum, row) => sum + row.amount, 0);
  const rated = rows.filter((row) => row.incentive !== null);
  return {
    rows: rows.map((row) => ({
      employee: row.employee_name ?? "",
      salesName: row.sales_name,
      amount: row.amount,
      previous: row.previous_amount,
      change: changeCell(row.amount, row.previous_amount),
      share: shareOf(row.amount, amount),
      rate: row.incentive === null ? null : row.rate,
      incentive: row.incentive,
      note: salesNote(row),
    })),
    amount,
    previous: rows.reduce((sum, row) => sum + row.previous_amount, 0),
    incentive: rated.length > 0 ? rated.reduce((sum, row) => sum + (row.incentive ?? 0), 0) : null,
  };
}

export type BreakdownLine = {
  kind: "Pemasukan" | "Pengeluaran";
  category: string;
  subcategory: string;
  item: string;
  level: BreakdownRow["level"];
  amount: number;
  count: number;
  previous: number;
  change: number | "Baru" | "-";
};

const byAmount = (a: BreakdownRow, b: BreakdownRow) => b.amount - a.amount || (a.item_name ?? a.subcategory_name ?? a.category_name).localeCompare(b.item_name ?? b.subcategory_name ?? b.category_name, "id");

export function breakdownLines(rows: BreakdownRow[]): BreakdownLine[] {
  const lines: BreakdownLine[] = [];
  const line = (row: BreakdownRow): BreakdownLine => ({
    kind: row.kind === "inflow" ? "Pemasukan" : "Pengeluaran",
    category: row.category_name,
    subcategory: row.subcategory_name ?? "",
    item: row.item_name ?? "",
    level: row.level,
    amount: row.amount,
    count: row.count,
    previous: row.previous_amount,
    change: changeCell(row.amount, row.previous_amount),
  });
  for (const kind of ["inflow", "outflow"] as const) {
    const mine = rows.filter((row) => row.kind === kind);
    for (const category of mine.filter((row) => row.level === "category").sort(byAmount)) {
      lines.push(line(category));
      for (const sub of mine.filter((row) => row.level === "subcategory" && row.category_id === category.category_id).sort(byAmount)) {
        lines.push(line(sub));
        for (const item of mine.filter((row) => row.level === "item" && row.subcategory_id === sub.subcategory_id).sort(byAmount)) lines.push(line(item));
      }
    }
  }
  return lines;
}

export type PurchaseItemRow = { subcategory: string; item: string; count: number; total: number };

/** Pembelian per nama barang; a purchase of several barang counts each barang with its own amount. */
export function purchaseItemRows(items: ItemTotal[]): PurchaseItemRow[] {
  return items.map((item) => ({ subcategory: item.subcategory_name, item: item.item_name, count: item.count, total: item.total }));
}

export type OutflowSheetRow = { outflow: ReportOutflow; subcategory: string; item: string; amount: number; part: string };

/** One row per barang of a purchase with several barang, so rincian and nama barang always describe the amount beside them. */
export function outflowSheetRows(outflows: ReportOutflow[]): OutflowSheetRow[] {
  return outflows.flatMap((outflow) => {
    const lines = outflow.lines ?? [];
    if (lines.length === 0) return [{ outflow, subcategory: outflow.subcategory_name, item: outflow.item_name ?? "", amount: outflow.amount, part: "" }];
    return lines.map((line) => ({
      outflow,
      subcategory: line.subcategory_name ?? "",
      item: line.item_name ?? "",
      amount: line.amount,
      part: `${line.line_no} dari ${lines.length}`,
    }));
  });
}
