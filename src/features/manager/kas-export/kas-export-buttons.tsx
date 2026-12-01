"use client";

import { FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui";
import { getCashBook } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { monthBounds } from "@/lib/format";
import { ledgerFileName, PDF_TYPE, XLSX_TYPE } from "../reports/deliver";
import { BUSY_LABEL, useFileExport, type ExportJob } from "../reports/use-file-export";

export type KasExportButtonsProps = {
  accountId: string;
  /** `YYYY-MM`. */
  month: string;
};

/** Downloads the ledger of one kas for one month as Excel or PDF. Managers only; staff see nothing. */
export function KasExportButtons({ accountId, month }: KasExportButtonsProps) {
  const me = useMe();
  const { busy, run, status } = useFileExport();
  if (me.role !== "manager") return null;

  function exportAs(job: ExportJob) {
    const bounds = monthBounds(month);
    const to = bounds.to > me.today ? me.today : bounds.to;
    return run(job, async () => {
      const book = await getCashBook(accountId, bounds.from, to);
      if (!book.ok) return book.error;
      const input = { book: book.data, generatedAt: new Date(), author: me.name };
      if (job === "pdf") {
        const { buildLedgerPdf } = await import("./ledger-pdf");
        return new File([await buildLedgerPdf(input)], ledgerFileName(book.data.account.name, month, "pdf"), { type: PDF_TYPE });
      }
      const { buildLedgerWorkbook } = await import("./ledger-excel");
      return new File([await buildLedgerWorkbook(input)], ledgerFileName(book.data.account.name, month, "xlsx"), { type: XLSX_TYPE });
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Unduh buku kas bulan ini" className="flex flex-wrap gap-2">
        <Button variant="secondary" icon={FileSpreadsheet} disabled={busy === "pdf"} loading={busy === "excel"} loadingLabel={BUSY_LABEL} onClick={() => exportAs("excel")}>
          Excel
        </Button>
        <Button variant="secondary" icon={FileText} disabled={busy === "excel"} loading={busy === "pdf"} loadingLabel={BUSY_LABEL} onClick={() => exportAs("pdf")}>
          PDF
        </Button>
      </div>
      {status}
    </div>
  );
}
