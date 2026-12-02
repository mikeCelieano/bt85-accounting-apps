"use client";

import { Columns3, FileSpreadsheet, FileText } from "lucide-react";
import { useMemo, useState } from "react";
import { Button, DataTable, EmptyState, MonthNavigator, PageHeader, Select, SkeletonList, type DataColumn } from "@/components/ui";
import { getKasReport, type KasReport } from "@/lib/api";
import { usePhoneLayout } from "@/features/entries/viewport";
import { useMe } from "@/lib/auth";
import { addMonths, monthBounds, monthOf } from "@/lib/format";
import { NoKasState } from "../no-kas";
import { BoldFigures, ErrorBanner } from "../ui";
import { useApi } from "../use-api";
import { kasReportFileName, PDF_TYPE, XLSX_TYPE } from "../reports/deliver";
import { BUSY_LABEL, useFileExport } from "../reports/use-file-export";
import { figureText, KIND_INFO, periodFileLabel, reportColumns, reportLines, takeaway, type ExportInput, type ReportKind, type ReportLine } from "./model";
import { useHiddenColumns } from "./column-choice";
import { ColumnChooser } from "./column-chooser";
import { DayCards, ReportCards } from "./report-cards";
import { ReportTable } from "./report-table";
import { YearNavigator } from "./year-navigator";

const ALL_KAS = "";
const HISTORY_YEARS = 9;
const HISTORY_MONTHS = 119;

const NOTES: Record<ReportKind, string> = {
  harian: "Pendapatan adalah setoran ditambah Transaksi In-Out. Saldo akhir adalah saldo kas pada akhir hari itu.",
  bulanan: "HPP dihitung dari total pembelian pada bulan itu (aplikasi tidak mencatat stok). Transfer antar kas tidak memengaruhi laba.",
  tahunan: "HPP dihitung dari total pembelian pada tahun itu (aplikasi tidak mencatat stok). Transfer antar kas tidak memengaruhi laba.",
};

type Range = { from: string; to: string };

function rangeFor(kind: ReportKind, today: string, month: string, year: number): Range {
  const cap = (day: string) => (day > today ? today : day);
  if (kind === "harian") {
    const bounds = monthBounds(month);
    return { from: bounds.from, to: cap(bounds.to) };
  }
  if (kind === "bulanan") return { from: `${year}-01-01`, to: cap(`${year}-12-31`) };
  return { from: `${Number(today.slice(0, 4)) - 19}-01-01`, to: today };
}

function tableColumns(kind: ReportKind, showTransfers: boolean): DataColumn<ReportLine>[] {
  return reportColumns(kind, showTransfers).map((column, index) =>
    index === 0
      ? { id: column.id, header: column.header, phone: column.phone, cell: (line) => <span className="font-semibold">{line.label}</span> }
      : { id: column.id, header: column.header, numeric: true, phone: column.phone, cell: (line) => figureText(column, line.figures) },
  );
}

export function KasReportPage({ kind }: { kind: ReportKind }) {
  const me = useMe();
  const today = me.today;
  const thisYear = Number(today.slice(0, 4));
  const [kasId, setKasId] = useState(ALL_KAS);
  const [month, setMonth] = useState(monthOf(today));
  const [year, setYear] = useState(thisYear);
  const { busy, run, status } = useFileExport();
  const phone = usePhoneLayout();
  const [chooserOpen, setChooserOpen] = useState(false);
  const [hiddenIds, setHiddenIds] = useHiddenColumns(kind);

  const range = useMemo(() => rangeFor(kind, today, month, year), [kind, today, month, year]);
  const info = KIND_INFO[kind];
  const report = useApi(() => getKasReport(info.granularity, range.from, range.to, kasId || null), `${kind}|${range.from}|${range.to}|${kasId}`);

  const data: KasReport | undefined = report.data;
  const showTransfers = kasId !== ALL_KAS;
  const columns = useMemo(() => tableColumns(kind, showTransfers), [kind, showTransfers]);
  const lines = useMemo(() => (data ? reportLines(kind, data) : []), [kind, data]);
  const periods = useMemo(() => lines.filter((line) => !line.total), [lines]);
  const total = useMemo(() => lines.find((line) => line.total), [lines]);
  const footer = useMemo(() => {
    if (!total) return undefined;
    return Object.fromEntries(reportColumns(kind, showTransfers).slice(1).map((column) => [column.id, figureText(column, total.figures)]));
  }, [total, kind, showTransfers]);
  const allColumns = useMemo(() => reportColumns(kind, showTransfers), [kind, showTransfers]);
  const hiddenColumns = useMemo(() => allColumns.slice(1).filter((column) => hiddenIds.includes(column.id)), [allColumns, hiddenIds]);
  const visibleColumns = useMemo(
    () => (hiddenColumns.length >= allColumns.length - 1 ? allColumns : allColumns.filter((column) => !hiddenColumns.includes(column))),
    [allColumns, hiddenColumns],
  );
  const adjustable = kind !== "harian";
  const kasName = kasId === ALL_KAS ? "Semua kas" : (me.accounts.find((account) => account.id === kasId)?.name ?? "Kas");
  const loading = !data && report.state.status === "loading";
  const exportable = data !== undefined && lines.length > 0;
  const dayCards = !adjustable && phone && !loading && lines.length > 0;

  function exportAs(job: "pdf" | "excel") {
    if (!data) return;
    const input: ExportInput = { kind, report: data, lines, columns: reportColumns(kind, showTransfers), kasName, generatedAt: new Date(), author: me.name };
    const period = periodFileLabel(kind, data, lines);
    return run(job, async () => {
      if (job === "pdf") {
        const { buildKasReportPdf } = await import("./export-pdf");
        return new File([await buildKasReportPdf(input)], kasReportFileName(info.name, period, "pdf"), { type: PDF_TYPE });
      }
      const { buildKasReportWorkbook } = await import("./export-excel");
      return new File([await buildKasReportWorkbook(input)], kasReportFileName(info.name, period, "xlsx"), { type: XLSX_TYPE });
    });
  }

  if (me.accounts.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title={info.title} />
        <NoKasState />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={info.title} />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-line bg-surface p-3 md:p-[16px]">
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <span aria-hidden className="shrink-0 text-base font-bold text-ink">
            Kas
          </span>
          <div className="min-w-0 flex-1 sm:w-56 sm:flex-none [&_label]:sr-only">
            <Select label="Kas" value={kasId} onChange={(event) => setKasId(event.currentTarget.value)}>
              <option value={ALL_KAS}>Semua kas</option>
              {me.accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </Select>
          </div>
        </div>
        {kind === "harian" && (
          <MonthNavigator compact={phone} value={month} onChange={setMonth} min={addMonths(monthOf(today), -HISTORY_MONTHS)} max={monthOf(today)} />
        )}
        {kind === "bulanan" && <YearNavigator compact={phone} value={year} min={thisYear - HISTORY_YEARS} max={thisYear} onChange={setYear} />}
        <div className="flex w-full flex-wrap gap-2 lg:ml-auto lg:w-auto">
          <Button
            variant="secondary"
            size="sm"
            icon={FileText}
            className="whitespace-nowrap max-lg:flex-1"
            disabled={!exportable || busy === "excel"}
            loading={busy === "pdf"}
            loadingLabel={BUSY_LABEL}
            onClick={() => exportAs("pdf")}
          >
            Unduh PDF
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={FileSpreadsheet}
            className="whitespace-nowrap max-lg:flex-1"
            disabled={!exportable || busy === "pdf"}
            loading={busy === "excel"}
            loadingLabel={BUSY_LABEL}
            onClick={() => exportAs("excel")}
          >
            Unduh Excel
          </Button>
          {phone && adjustable && (
            <Button variant="secondary" size="sm" icon={Columns3} className="whitespace-nowrap max-lg:flex-1" onClick={() => setChooserOpen(true)}>
              Atur kolom
            </Button>
          )}
        </div>
      </div>
      {status}

      {report.state.status === "error" && <ErrorBanner error={report.state.error} onRetry={report.reload} />}

      {data && lines.length > 0 && !(phone && adjustable) && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="min-w-0 flex-1 basis-80 text-base text-ink-soft [text-wrap:pretty]">
            <BoldFigures text={takeaway(kind, lines)} />
          </p>
          {adjustable && (
            <Button variant="secondary" icon={Columns3} onClick={() => setChooserOpen(true)}>
              Atur kolom
            </Button>
          )}
        </div>
      )}
      {adjustable && hiddenColumns.length > 0 && (
        <p className="text-base text-ink-soft">{hiddenColumns.length} kolom disembunyikan. Unduhan PDF dan Excel tetap memuat semua kolom.</p>
      )}

      {adjustable && loading && (
        <div className="rounded-card border border-line bg-surface p-3">
          <SkeletonList rows={8} />
        </div>
      )}
      {adjustable && !loading && lines.length > 0 && !phone && (
        <ReportTable caption={`${info.title}, ${kasName}`} kind={kind} columns={visibleColumns} periods={periods} total={total} />
      )}
      {adjustable && !loading && lines.length > 0 && phone && (
        <ReportCards
          caption={`${info.title}, ${kasName}`}
          kind={kind}
          columns={visibleColumns}
          periods={periods}
          total={total}
          summaryTitle={kind === "bulanan" ? `Ringkasan ${year}` : "Ringkasan semua tahun"}
        />
      )}
      {dayCards && <DayCards caption={`${info.title}, ${kasName}`} columns={allColumns} periods={periods} total={total} />}
      {!dayCards && (!adjustable || (!loading && lines.length === 0)) && (
        <DataTable
          caption={`${info.title}, ${kasName}`}
          columns={columns}
          rows={periods}
          footer={footer}
          rowKey={(line) => line.id}
          loading={loading}
          loadingRows={8}
          empty={
            report.state.status === "error" ? (
              <></>
            ) : (
              <EmptyState title="Belum ada catatan" description="Tidak ada catatan pada periode dan kas ini. Pilih periode atau kas lain." />
            )
          }
        />
      )}
      {lines.length > 0 && <p className="text-base text-ink-soft">{NOTES[kind]}</p>}
      {adjustable && (
        <ColumnChooser open={chooserOpen} onClose={() => setChooserOpen(false)} columns={allColumns.slice(1)} hidden={hiddenIds} onChange={setHiddenIds} />
      )}
    </div>
  );
}
