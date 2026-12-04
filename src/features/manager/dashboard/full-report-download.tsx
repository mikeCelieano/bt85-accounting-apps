"use client";

import { FileSpreadsheet, FileText } from "lucide-react";
import { useId, type ReactNode } from "react";
import { Button } from "@/components/ui";
import { getDashboard, getReportData, type Dashboard, type DateRange } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { fullReportFileName, PDF_TYPE, XLSX_TYPE } from "../reports/deliver";
import { BUSY_LABEL, useFileExport, type ExportJob } from "../reports/use-file-export";

function sameWindows(dashboard: Dashboard, period: DateRange, comparison: DateRange | null): boolean {
  const { previous_period: previous } = dashboard;
  return (
    dashboard.period.from === period.from &&
    dashboard.period.to === period.to &&
    (comparison === null || (previous.from === comparison.from && previous.to === comparison.to))
  );
}

/**
 * The two download buttons for the page header, and the result banner that belongs below the header. `dashboard` is
 * what the page already shows; the files reuse it when it is for the same period and comparison, so the numbers match.
 */
export function useFullReportDownload({
  period,
  comparison,
  disabled,
  dashboard,
}: {
  period: DateRange;
  /** The window the figures are set against; null for a period that is not compared. */
  comparison: DateRange | null;
  disabled: boolean;
  dashboard: Dashboard | null;
}): { actions: ReactNode; status: ReactNode } {
  const { from, to } = period;
  const me = useMe();
  const { busy, run, status } = useFileExport();
  const labelId = useId();
  const hintId = useId();

  function exportAs(job: ExportJob) {
    return run(job, async () => {
      const known = dashboard && sameWindows(dashboard, period, comparison) ? dashboard : null;
      const [report, source] = await Promise.all([getReportData(from, to), known ? { ok: true as const, data: known } : getDashboard(from, to, comparison)]);
      if (!report.ok) return report.error;
      if (!source.ok) return source.error;
      const input = { report: report.data, dashboard: source.data, comparison, generatedAt: new Date(), author: me.name };
      if (job === "pdf") {
        const { buildFullReportPdf } = await import("../full-report/export-pdf");
        return new File([await buildFullReportPdf(input)], fullReportFileName(from, to, "pdf"), { type: PDF_TYPE });
      }
      const { buildFullReportWorkbook } = await import("../full-report/export-excel");
      return new File([await buildFullReportWorkbook(input)], fullReportFileName(from, to, "xlsx"), { type: XLSX_TYPE });
    });
  }

  const actions = (
    <div className="flex flex-col sm:items-end">
      <div role="group" aria-labelledby={labelId} aria-describedby={hintId} className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span id={labelId} className="text-base text-ink-soft">
          Unduh laporan lengkap
        </span>
        <Button size="sm" variant="secondary" icon={FileText} disabled={disabled || busy === "excel"} loading={busy === "pdf"} loadingLabel={BUSY_LABEL} onClick={() => exportAs("pdf")}>
          PDF
        </Button>
        <Button size="sm" variant="secondary" icon={FileSpreadsheet} disabled={disabled || busy === "pdf"} loading={busy === "excel"} loadingLabel={BUSY_LABEL} onClick={() => exportAs("excel")}>
          Excel
        </Button>
      </div>
      <p id={hintId} className="sr-only text-base text-ink-soft sm:not-sr-only">
        Ringkasan laba-rugi, rincian, saldo kas, dan semua catatan.
      </p>
    </div>
  );

  return { actions, status };
}
