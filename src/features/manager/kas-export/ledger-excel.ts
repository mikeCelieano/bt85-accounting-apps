import { formatDateTime } from "@/lib/format";
import { addReportSheet, DATE_FORMAT, dayCell, IDR_FORMAT, newWorkbook, toBlob, type Column } from "../reports/excel";
import { ledgerColumns, ledgerLines, ledgerPeriod, ledgerTitle, type LedgerColumnKey, type LedgerInput, type LedgerLine } from "./model";

const WIDTHS: Record<LedgerColumnKey, number> = {
  type: 18,
  date: 14,
  category: 20,
  detail: 24,
  item: 24,
  itemAmount: 22,
  description: 44,
  by: 22,
  inflow: 22,
  outflow: 22,
  balance: 22,
};
const MONEY = new Set<LedgerColumnKey>(["itemAmount", "inflow", "outflow", "balance"]);

const cellValue = (line: LedgerLine, key: LedgerColumnKey) => (key === "date" ? dayCell(line.date) : line[key]);

export async function buildLedgerWorkbook({ book, generatedAt, author }: LedgerInput): Promise<Blob> {
  const lines = ledgerLines(book);
  const keys = ledgerColumns(lines);
  const columns: Column[] = keys.map(({ key, header }) => ({
    header,
    width: WIDTHS[key],
    ...(key === "date" ? { format: DATE_FORMAT } : {}),
    ...(MONEY.has(key) ? { format: IDR_FORMAT, align: "right" as const } : {}),
  }));

  const workbook = await newWorkbook();
  addReportSheet(workbook, {
    name: "Buku Kas",
    title: ledgerTitle(book),
    meta: [ledgerPeriod(book), `Dibuat ${formatDateTime(generatedAt)} oleh ${author}`],
    columns,
    rows: lines.map((line) => ({
      emphasis: line.kind === "summary",
      detail: line.kind === "detail",
      values: keys.map(({ key }) => cellValue(line, key)),
    })),
  });
  return toBlob(workbook);
}
