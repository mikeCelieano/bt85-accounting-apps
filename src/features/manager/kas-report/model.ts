import type { PhoneSlot } from "@/components/ui";
import type { KasReport, KasReportFigures, KasReportGranularity } from "@/lib/api";
import { formatDate, formatDateLong, formatIDR, formatMonthYear, MONTH_NAMES } from "@/lib/format";
import { describeChange, formatRatio } from "../numbers";

export type ReportKind = "harian" | "bulanan" | "tahunan";

export const KIND_INFO: Record<ReportKind, { title: string; name: "Harian" | "Bulanan" | "Tahunan"; granularity: KasReportGranularity; periodHeader: string }> = {
  harian: { title: "Laporan Kas Harian", name: "Harian", granularity: "day", periodHeader: "Tanggal" },
  bulanan: { title: "Laporan Kas Bulanan", name: "Bulanan", granularity: "month", periodHeader: "Bulan" },
  tahunan: { title: "Laporan Kas Tahunan", name: "Tahunan", granularity: "year", periodHeader: "Tahun" },
};

export type ReportColumn = {
  id: string;
  header: string;
  /** Absent on the first column, which holds the period. */
  read?: (figures: KasReportFigures) => number | null;
  format?: "money" | "ratio";
  phone?: PhoneSlot;
};

export type ReportLine = {
  id: string;
  /** First day of the period, or `null` for the totals line. */
  start: string | null;
  label: string;
  figures: KasReportFigures;
  total: boolean;
};

const money = (id: string, header: string, read: (figures: KasReportFigures) => number, phone?: PhoneSlot): ReportColumn => ({
  id,
  header,
  read,
  format: "money",
  phone,
});

export function reportColumns(kind: ReportKind, showTransfers: boolean): ReportColumn[] {
  const period: ReportColumn = { id: "period", header: KIND_INFO[kind].periodHeader, phone: "primary" };
  if (kind === "harian") {
    return [
      period,
      money("pendapatan", "Pendapatan", (f) => f.pendapatan, "amount"),
      money("pengeluaran", "Pengeluaran", (f) => f.pengeluaran, "subAmount"),
      ...(showTransfers
        ? [
            money("transfer_masuk", "Transfer masuk", (f) => f.transfer_masuk, "subAmount"),
            money("transfer_keluar", "Transfer keluar", (f) => f.transfer_keluar, "subAmount"),
          ]
        : []),
      money("closing", "Saldo akhir", (f) => f.closing, "subAmount"),
    ];
  }
  return [
    period,
    money("pendapatan", "Pendapatan", (f) => f.pendapatan, "amount"),
    money("hpp", "HPP", (f) => f.hpp, "subAmount"),
    money("laba_kotor", "Laba Kotor", (f) => f.laba_kotor, "subAmount"),
    { id: "margin", header: "Margin Laba Kotor", read: (f) => f.margin_laba_kotor, format: "ratio", phone: "subAmount" },
    money("biaya_operasional", "Biaya operasional", (f) => f.biaya_operasional, "subAmount"),
    money("laba_bersih", "Laba Bersih", (f) => f.laba_bersih, "subAmount"),
    money("closing", "Saldo akhir", (f) => f.closing, "subAmount"),
  ];
}

export function figureText(column: ReportColumn, figures: KasReportFigures): string {
  const value = column.read?.(figures) ?? null;
  if (column.format === "ratio") return formatRatio(value);
  return formatIDR(value ?? 0);
}

function periodLabel(kind: ReportKind, start: string): string {
  if (kind === "harian") return formatDateLong(start);
  if (kind === "bulanan") return formatMonthYear(start.slice(0, 7));
  return start.slice(0, 4);
}

export const hasActivity = (f: KasReportFigures) =>
  f.pendapatan !== 0 || f.pendapatan_lain !== 0 || f.pengeluaran !== 0 || f.transfer_masuk !== 0 || f.transfer_keluar !== 0;

/** One line per period and a closing totals line. Years before the first entry are left out. */
export function reportLines(kind: ReportKind, report: KasReport): ReportLine[] {
  const firstActive = report.rows.findIndex(hasActivity);
  if (kind === "tahunan" && firstActive < 0) return [];
  const rows = kind === "tahunan" ? report.rows.slice(firstActive) : report.rows;
  const lines: ReportLine[] = rows.map((row) => ({
    id: row.period_start,
    start: row.period_start,
    label: periodLabel(kind, row.period_start),
    figures: row,
    total: false,
  }));
  if (lines.length === 0) return lines;
  return [...lines, { id: "total", start: null, label: "Total", figures: report.totals, total: true }];
}

/** Month rows drop the year; the page already shows it in the year picker. */
export function tableLabel(kind: ReportKind, line: ReportLine): string {
  if (kind === "bulanan" && line.start) return MONTH_NAMES[Number(line.start.slice(5, 7)) - 1];
  return line.label;
}

export function periodLine(report: KasReport, lines: ReportLine[]): string {
  const first = lines.find((line) => line.start !== null)?.start ?? report.period.from;
  const from = first > report.period.from ? first : report.period.from;
  return `Periode: ${formatDate(from)} sampai ${formatDate(report.period.to)}`;
}

export function periodFileLabel(kind: ReportKind, report: KasReport, lines: ReportLine[]): string {
  const first = lines.find((line) => line.start !== null)?.start ?? report.period.from;
  if (kind === "harian") return first.slice(0, 7);
  if (kind === "bulanan") return first.slice(0, 4);
  const [firstYear, lastYear] = [first.slice(0, 4), report.period.to.slice(0, 4)];
  return firstYear === lastYear ? firstYear : `${firstYear}-${lastYear}`;
}

export function takeaway(kind: ReportKind, lines: ReportLine[]): string {
  const periods = lines.filter((line) => !line.total);
  const total = lines.find((line) => line.total);
  if (!total || periods.length === 0) return "Belum ada catatan pada periode ini.";

  const best = (key: "pendapatan" | "laba_bersih") =>
    periods.reduce((top, line) => (line.figures[key] > top.figures[key] ? line : top), periods[0]);

  if (kind === "harian") {
    const day = best("pendapatan");
    const where = formatMonthYear((periods[0].start ?? "").slice(0, 7));
    if (day.figures.pendapatan <= 0) return `Belum ada Pendapatan pada ${where}.`;
    return `Pendapatan ${where} ${formatIDR(total.figures.pendapatan)}, tertinggi pada ${day.label} (${formatIDR(day.figures.pendapatan)}).`;
  }

  if (kind === "bulanan") {
    const year = (periods[0].start ?? "").slice(0, 4);
    const month = best("laba_bersih");
    return `Laba Bersih tahun ${year} ${formatIDR(total.figures.laba_bersih)}. Bulan terbaik: ${month.label} (${formatIDR(month.figures.laba_bersih)}).`;
  }

  const current = periods[periods.length - 1];
  const sentence = `Laba Bersih ${current.label} ${formatIDR(current.figures.laba_bersih)}`;
  if (periods.length < 2) return `${sentence}.`;
  const before = periods[periods.length - 2];
  const change = describeChange(current.figures.laba_bersih, before.figures.laba_bersih);
  return `${sentence}, ${change.text.replace("periode sebelumnya", `tahun ${before.label}`)}.`;
}

export type ExportInput = {
  kind: ReportKind;
  report: KasReport;
  lines: ReportLine[];
  columns: ReportColumn[];
  kasName: string;
  generatedAt: Date;
  author: string;
};
