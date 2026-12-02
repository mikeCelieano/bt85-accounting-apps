import { formatDateTime } from "@/lib/format";
import { addReportSheet, DATE_FORMAT, dayCell, IDR_FORMAT, newWorkbook, toBlob, type Column } from "../reports/excel";
import { LEDGER_HEADERS, ledgerLines, ledgerPeriod, ledgerTitle, type LedgerInput } from "./model";

const WIDTHS = [18, 14, 20, 24, 24, 44, 22, 22, 22, 22];
const FIRST_MONEY_COLUMN = 7;

export async function buildLedgerWorkbook({ book, generatedAt, author }: LedgerInput): Promise<Blob> {
  const columns: Column[] = LEDGER_HEADERS.map((header, index) => ({
    header,
    width: WIDTHS[index],
    ...(index === 1 ? { format: DATE_FORMAT } : {}),
    ...(index >= FIRST_MONEY_COLUMN ? { format: IDR_FORMAT, align: "right" as const } : {}),
  }));

  const workbook = await newWorkbook();
  addReportSheet(workbook, {
    name: "Buku Kas",
    title: ledgerTitle(book),
    meta: [ledgerPeriod(book), `Dibuat ${formatDateTime(generatedAt)} oleh ${author}`],
    columns,
    rows: ledgerLines(book).map((line) => ({
      emphasis: line.kind === "summary",
      values: [line.type, dayCell(line.date), line.category, line.detail, line.item, line.description, line.by, line.inflow, line.outflow, line.balance],
    })),
  });
  return toBlob(workbook);
}
