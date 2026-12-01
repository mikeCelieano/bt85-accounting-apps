import { formatDateTime } from "@/lib/format";
import { renderPdf, type PdfColumn } from "../reports/pdf-kit";
import { figureText, KIND_INFO, periodLine, type ExportInput } from "./model";

export function buildKasReportPdf(input: ExportInput): Promise<Blob> {
  const { kind, report, lines, columns, kasName, generatedAt, author } = input;
  const wide = columns.length > 4;
  const pdfColumns: PdfColumn[] = columns.map((column, index) =>
    index === 0 ? { label: column.header, width: kind === "harian" ? 108 : 80 } : { label: column.header, flex: 1, align: "right" },
  );
  return renderPdf({
    title: KIND_INFO[kind].title,
    meta: [periodLine(report, lines), `Kas: ${kasName}`],
    columns: pdfColumns,
    rows: lines.map((line) => ({
      cells: columns.map((column, index) => (index === 0 ? line.label : figureText(column, line.figures))),
      emphasis: line.total,
    })),
    generated: `Dibuat ${formatDateTime(generatedAt)} oleh ${author}`,
    landscape: wide,
    fontSize: wide ? 8.5 : 9,
  });
}
