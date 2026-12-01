import type { Breakdowns, Kpis, ReportData } from "@/lib/api";
import { formatDate } from "@/lib/format";

export const REPORT_TITLE = "Laporan Keuangan BT85";

export type FullReportInput = { report: ReportData; generatedAt: Date; author: string };

export const periodText = (report: ReportData) => `Periode: ${formatDate(report.period.from)} sampai ${formatDate(report.period.to)}`;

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
