import type { Workbook } from "exceljs";
import { formatDateTime } from "@/lib/format";
import { addReportSheet, addTable, DATE_FORMAT, dayCell, IDR_FORMAT, newWorkbook, PERCENT_FORMAT, toBlob, type Column, type SheetRow } from "../reports/excel";
import {
  breakdownLines,
  comparisonText,
  outflowSheetRows,
  periodText,
  purchaseItemRows,
  REPORT_TITLE,
  revenueSources,
  salesIncentiveRows,
  salesPerformance,
  summaryRows,
  type FullReportInput,
  type ShareRow,
} from "./model";

const money = (header: string, width = 22): Column => ({ header, width, format: IDR_FORMAT, align: "right" });
const share: Column = { header: "Bagian", width: 12, format: PERCENT_FORMAT, align: "right" };
const text = (header: string, width: number): Column => ({ header, width });
const orDash = (value: number | null) => (value === null ? "-" : value);
const RATE_FORMAT = '0.00"%"';
const changeFormat = (value: number | string) => (typeof value === "number" ? PERCENT_FORMAT : undefined);
const CHANGE_COLUMN: Column = { header: "Perubahan", width: 14, align: "right" };

function sharesSheet(workbook: Workbook, input: FullReportInput, options: { name: string; title: string; first: string; rows: ShareRow[]; total: number }) {
  const rows: SheetRow[] = options.rows.map((row) => ({ values: [row.name, row.amount, orDash(row.share)] }));
  rows.push({ values: ["Total", options.total, options.total > 0 ? 1 : "-"], emphasis: true });
  addReportSheet(workbook, {
    name: options.name,
    title: options.title,
    meta: [periodText(input.report)],
    columns: [text(options.first, 36), money("Nominal"), share],
    rows,
  });
}

export async function buildFullReportWorkbook(input: FullReportInput): Promise<Blob> {
  const { report, comparison, generatedAt, author } = input;
  const { kpis, breakdowns, balances } = report;
  const comparisonMeta = comparison ? [comparisonText(comparison)] : [];
  const workbook = await newWorkbook();

  addReportSheet(workbook, {
    name: "Ringkasan",
    title: REPORT_TITLE,
    meta: [periodText(report), `Dibuat ${formatDateTime(generatedAt)} oleh ${author}`],
    columns: [text("Keterangan", 46), money("Nominal", 24)],
    rows: summaryRows(kpis).map((row) => ({
      values: [row.label, orDash(row.value)],
      formats: [undefined, row.kind === "ratio" ? PERCENT_FORMAT : undefined],
      emphasis: row.strong,
    })),
  });

  sharesSheet(workbook, input, { name: "Pendapatan", title: "Pendapatan per sumber", first: "Sumber", rows: revenueSources(breakdowns, kpis.revenue), total: kpis.revenue });
  const sales = salesIncentiveRows(salesPerformance(input));
  addReportSheet(workbook, {
    name: "Sales TO & insentif",
    title: "Sales TO per sales dan insentifnya",
    meta: [periodText(report), ...comparisonMeta, "Insentif dihitung dari rate yang berlaku di tanggal tiap catatan."],
    columns: [
      text("Karyawan", 26),
      text("Nama sales", 24),
      money("Sales TO"),
      ...(comparison ? [money("Periode sebelumnya"), CHANGE_COLUMN] : []),
      share,
      { header: "Rate", width: 10, format: RATE_FORMAT, align: "right" },
      money("Insentif"),
      text("Catatan", 44),
    ],
    rows: [
      ...sales.rows.map((row) => ({
        values: [row.employee, row.salesName, row.amount, ...(comparison ? [row.previous, row.change] : []), orDash(row.share), orDash(row.rate), orDash(row.incentive), row.note],
        formats: comparison ? [undefined, undefined, undefined, undefined, changeFormat(row.change)] : undefined,
      })),
      { values: ["Total", "", sales.amount, ...(comparison ? [sales.previous, ""] : []), sales.amount > 0 ? 1 : "-", "", orDash(sales.incentive), ""], emphasis: true },
    ],
  });

  const expenses = breakdowns.outflow_by_subcategory.map((item) => ({
    values: [item.category_name, item.name, item.amount, orDash(kpis.total_outflow > 0 ? item.amount / kpis.total_outflow : null)],
  }));
  addReportSheet(workbook, {
    name: "Pengeluaran",
    title: "Pengeluaran per kategori dan rincian",
    meta: [periodText(report)],
    columns: [text("Kategori", 26), text("Rincian", 30), money("Nominal"), share],
    rows: [...expenses, { values: ["Total", "", kpis.total_outflow, kpis.total_outflow > 0 ? 1 : "-"], emphasis: true }],
  });

  addReportSheet(workbook, {
    name: "Rincian per kategori",
    title: "Pemasukan dan pengeluaran per kategori, rincian, dan nama barang",
    meta: [periodText(report), ...comparisonMeta, "Satu pembelian dengan beberapa barang dibagi per barang."],
    columns: [
      text("Jenis", 14),
      text("Kategori", 22),
      text("Rincian", 26),
      text("Nama barang", 26),
      money("Nominal"),
      { header: "Catatan", width: 10, align: "right" },
      ...(comparison ? [money("Periode sebelumnya"), CHANGE_COLUMN] : []),
    ],
    rows: breakdownLines(input.dashboard.breakdown ?? []).map((row) => ({
      values: [row.kind, row.category, row.subcategory, row.item, row.amount, row.count, ...(comparison ? [row.previous, row.change] : [])],
      formats: comparison ? [undefined, undefined, undefined, undefined, undefined, undefined, undefined, changeFormat(row.change)] : undefined,
      emphasis: row.level === "category",
    })),
  });

  const purchases = purchaseItemRows(input.dashboard.purchase_by_item ?? []);
  addReportSheet(workbook, {
    name: "Pembelian per barang",
    title: "Pembelian per nama barang",
    meta: [periodText(report), "Satu pembelian dengan beberapa barang dihitung per barang."],
    columns: [text("Rincian", 30), text("Nama barang", 30), { header: "Catatan", width: 10, align: "right" }, money("Total")],
    rows: [
      ...purchases.map((row) => ({ values: [row.subcategory, row.item, row.count, row.total] })),
      { values: ["Total", "", "", purchases.reduce((sum, row) => sum + row.total, 0)], emphasis: true },
    ],
  });

  addReportSheet(workbook, {
    name: "Saldo Kas",
    title: "Saldo per kas",
    meta: [periodText(report)],
    columns: [text("Kas", 26), money("Saldo awal"), money("Masuk"), money("Keluar"), money("Transfer masuk"), money("Transfer keluar"), money("Saldo akhir")],
    rows: balances.map((row) => ({ values: [row.name, row.opening, row.total_inflow, row.total_outflow, row.transfers_in, row.transfers_out, row.closing] })),
  });

  addTable(
    workbook,
    "Pemasukan",
    [
      { header: "Tanggal", width: 14, format: DATE_FORMAT },
      text("Kas", 20),
      text("Kategori", 20),
      text("Rincian", 22),
      text("Nama sales", 20),
      money("Nominal"),
      text("Deskripsi", 40),
      text("Dibuat otomatis (In-Out)", 16),
      text("Dicatat oleh", 22),
    ],
    report.inflows.map((row) => [
      dayCell(row.entry_date),
      row.account_name,
      row.category_name,
      row.subcategory_name,
      row.sales_by ?? "",
      row.amount,
      row.note ?? "",
      row.is_in_out_total ? "Ya" : "",
      row.created_by_name ?? "Sistem",
    ]),
  );

  addTable(
    workbook,
    "Pengeluaran (rincian)",
    [
      { header: "Tanggal", width: 14, format: DATE_FORMAT },
      text("Kas", 20),
      text("Kategori", 20),
      text("Rincian", 22),
      text("Nama barang", 22),
      money("Nominal"),
      text("Daftar barang", 14),
      text("Deskripsi", 40),
      text("Transaksi In-Out", 16),
      text("Dicatat oleh", 22),
    ],
    outflowSheetRows(report.outflows).map(({ outflow, subcategory, item, amount, part }) => [
      dayCell(outflow.entry_date),
      outflow.account_name,
      outflow.category_name,
      subcategory,
      item,
      amount,
      part,
      outflow.note ?? "",
      outflow.is_in_out ? "Ya" : "",
      outflow.created_by_name ?? "Sistem",
    ]),
  );

  addTable(
    workbook,
    "Transfer",
    [{ header: "Tanggal", width: 14, format: DATE_FORMAT }, text("Dari kas", 22), text("Ke kas", 22), money("Nominal"), text("Deskripsi", 40), text("Dicatat oleh", 22)],
    report.transfers.map((row) => [dayCell(row.entry_date), row.source_account_name, row.destination_account_name, row.amount, row.note ?? "", row.created_by_name ?? "Sistem"]),
  );

  return toBlob(workbook);
}
