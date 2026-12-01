"use client";

import { FileSpreadsheet, FileText } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui";
import { getReportData } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { fullReportFileName, PDF_TYPE, XLSX_TYPE } from "../reports/deliver";
import { BUSY_LABEL, useFileExport, type ExportJob } from "../reports/use-file-export";

export function FullReportDownload({ from, to, disabled }: { from: string; to: string; disabled: boolean }) {
  const me = useMe();
  const { busy, run, status } = useFileExport();
  const labelId = useId();

  function exportAs(job: ExportJob) {
    return run(job, async () => {
      const report = await getReportData(from, to);
      if (!report.ok) return report.error;
      const input = { report: report.data, generatedAt: new Date(), author: me.name };
      if (job === "pdf") {
        const { buildFullReportPdf } = await import("../full-report/export-pdf");
        return new File([await buildFullReportPdf(input)], fullReportFileName(from, to, "pdf"), { type: PDF_TYPE });
      }
      const { buildFullReportWorkbook } = await import("../full-report/export-excel");
      return new File([await buildFullReportWorkbook(input)], fullReportFileName(from, to, "xlsx"), { type: XLSX_TYPE });
    });
  }

  return (
    <div className="mt-4 flex flex-col gap-3 border-t border-line pt-4">
      <div role="group" aria-labelledby={labelId} className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-64">
          <p id={labelId} className="text-base font-bold text-ink">
            Unduh laporan lengkap
          </p>
          <p className="text-base text-ink-soft">Ringkasan laba-rugi, rincian pendapatan dan pengeluaran, saldo kas, dan semua catatan pada periode ini.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={FileText} disabled={disabled || busy === "excel"} loading={busy === "pdf"} loadingLabel={BUSY_LABEL} onClick={() => exportAs("pdf")}>
            PDF
          </Button>
          <Button variant="secondary" icon={FileSpreadsheet} disabled={disabled || busy === "pdf"} loading={busy === "excel"} loadingLabel={BUSY_LABEL} onClick={() => exportAs("excel")}>
            Excel
          </Button>
        </div>
      </div>
      {status}
    </div>
  );
}
