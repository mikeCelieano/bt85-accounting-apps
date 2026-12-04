import { formatDateTime, formatIDR } from "@/lib/format";
import { formatRatio } from "../numbers";
import { renderSectionsPdf, type PdfColumn } from "../reports/pdf-kit";
import { formatRate } from "../dashboard/sales";
import { expenseLines, periodText, REPORT_TITLE, revenueSources, salesIncentiveRows, salesPerformance, summaryRows, type FullReportInput, type ShareRow } from "./model";

const shareColumns = (first: string): PdfColumn[] => [
  { label: first, flex: 1 },
  { label: "Nominal", width: 130, align: "right" },
  { label: "Bagian", width: 55, align: "right" },
];

const shareCells = (row: ShareRow) => [row.name, formatIDR(row.amount), formatRatio(row.share)];

export function buildFullReportPdf(input: FullReportInput): Promise<Blob> {
  const { report, generatedAt, author } = input;
  const { kpis, breakdowns, balances } = report;
  const sales = salesIncentiveRows(salesPerformance(input));

  return renderSectionsPdf({
    title: REPORT_TITLE,
    meta: [periodText(report), `Dibuat ${formatDateTime(generatedAt)} oleh ${author}`],
    footer: `${REPORT_TITLE}: ${periodText(report).replace("Periode: ", "")}`,
    sections: [
      {
        heading: "Ringkasan laba-rugi",
        columns: [{ label: "Keterangan", flex: 1 }, { label: "Nominal", width: 150, align: "right" }],
        rows: summaryRows(kpis).map((row) => ({
          cells: [row.label, row.value === null ? "-" : row.kind === "ratio" ? formatRatio(row.value) : formatIDR(row.value)],
          bold: row.strong,
        })),
      },
      {
        heading: "Pendapatan per sumber",
        columns: shareColumns("Sumber"),
        rows: revenueSources(breakdowns, kpis.revenue).map((row) => ({ cells: shareCells(row) })),
        empty: "Belum ada Pendapatan pada periode ini.",
      },
      {
        heading: "Sales TO dan insentif",
        columns: [
          { label: "Karyawan / nama sales", flex: 1 },
          { label: "Sales TO", width: 105, align: "right" },
          { label: "Bagian", width: 45, align: "right" },
          { label: "Rate", width: 40, align: "right" },
          { label: "Insentif", width: 100, align: "right" },
        ],
        rows: [
          ...sales.rows.map((row) => ({
            cells: [
              row.employee && row.employee.toLowerCase() !== row.salesName.toLowerCase() ? `${row.employee} (${row.salesName})` : row.employee || row.salesName,
              formatIDR(row.amount),
              formatRatio(row.share),
              row.rate === null ? "-" : formatRate(row.rate),
              row.incentive === null ? "-" : formatIDR(row.incentive),
            ],
          })),
          ...(sales.rows.length > 0 ? [{ cells: ["Total", formatIDR(sales.amount), "", "", sales.incentive === null ? "-" : formatIDR(sales.incentive)], emphasis: true }] : []),
        ],
        empty: "Belum ada Sales TO pada periode ini.",
      },
      {
        heading: "Pengeluaran per kategori dan rincian",
        columns: shareColumns("Kategori dan rincian"),
        rows: expenseLines(breakdowns, kpis.total_outflow).map((line) => ({
          cells: [line.detail === null ? line.category : `    ${line.detail}`, formatIDR(line.amount), formatRatio(line.share)],
          bold: line.detail === null,
        })),
        empty: "Belum ada pengeluaran pada periode ini.",
      },
      {
        heading: "Saldo per kas",
        fontSize: 7.5,
        columns: [
          { label: "Kas", width: 62 },
          { label: "Saldo awal", flex: 1, align: "right" },
          { label: "Masuk", flex: 1, align: "right" },
          { label: "Keluar", flex: 1, align: "right" },
          { label: "Transfer masuk", flex: 1, align: "right" },
          { label: "Transfer keluar", flex: 1, align: "right" },
          { label: "Saldo akhir", flex: 1, align: "right" },
        ],
        rows: balances.map((balance) => ({
          cells: [
            balance.name,
            formatIDR(balance.opening),
            formatIDR(balance.total_inflow),
            formatIDR(balance.total_outflow),
            formatIDR(balance.transfers_in),
            formatIDR(balance.transfers_out),
            formatIDR(balance.closing),
          ],
        })),
      },
    ],
  });
}
