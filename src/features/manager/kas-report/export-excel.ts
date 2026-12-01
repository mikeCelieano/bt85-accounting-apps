import { formatDateTime } from "@/lib/format";
import { addReportSheet, DATE_FORMAT, dayCell, IDR_FORMAT, newWorkbook, PERCENT_FORMAT, toBlob, type Column } from "../reports/excel";
import { KIND_INFO, periodLine, type ExportInput } from "./model";

export async function buildKasReportWorkbook(input: ExportInput): Promise<Blob> {
  const { kind, report, lines, columns, kasName, generatedAt, author } = input;
  const dated = kind === "harian";
  const sheetColumns: Column[] = columns.map((column, index) => {
    if (index === 0) return { header: column.header, width: dated ? 16 : 20, format: dated ? DATE_FORMAT : undefined };
    if (column.format === "ratio") return { header: column.header, width: 18, format: PERCENT_FORMAT, align: "right" };
    return { header: column.header, width: 24, format: IDR_FORMAT, align: "right" };
  });

  const workbook = await newWorkbook();
  addReportSheet(workbook, {
    name: KIND_INFO[kind].title,
    title: KIND_INFO[kind].title,
    meta: [periodLine(report, lines), `Kas: ${kasName}`, `Dibuat ${formatDateTime(generatedAt)} oleh ${author}`],
    columns: sheetColumns,
    rows: lines.map((line) => ({
      emphasis: line.total,
      values: columns.map((column, index) => {
        if (index === 0) return dated && line.start ? dayCell(line.start) : line.label;
        const value = column.read?.(line.figures) ?? null;
        return value === null ? "-" : value;
      }),
    })),
  });
  return toBlob(workbook);
}
