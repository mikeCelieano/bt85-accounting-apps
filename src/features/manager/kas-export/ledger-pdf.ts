import { formatDate, formatDateTime } from "@/lib/format";
import { renderPdf, type PdfColumn } from "../reports/pdf-kit";
import { ledgerColumns, ledgerLines, ledgerPeriod, ledgerTitle, moneyText, type LedgerColumnKey, type LedgerInput, type LedgerLine } from "./model";

const WIDTHS: Record<LedgerColumnKey, number> = {
  type: 66,
  date: 52,
  category: 74,
  detail: 84,
  item: 76,
  itemAmount: 84,
  description: 0,
  by: 70,
  inflow: 78,
  outflow: 78,
  balance: 82,
};
// The extra amount column takes its room from the text columns; Deskripsi keeps the rest.
const WITH_ITEM_AMOUNT: Partial<Record<LedgerColumnKey, number>> = { category: 62, detail: 76, item: 70, by: 60, inflow: 76, outflow: 76, balance: 80 };
type MoneyKey = "itemAmount" | "inflow" | "outflow" | "balance";
const isMoney = (key: LedgerColumnKey): key is MoneyKey => key === "itemAmount" || key === "inflow" || key === "outflow" || key === "balance";

function cellText(line: LedgerLine, key: LedgerColumnKey): string {
  // A barang line hangs under its entry, so it repeats neither the date nor the kategori.
  if (line.kind === "detail" && (key === "date" || key === "category")) return "";
  if (key === "date") return formatDate(line.date);
  if (isMoney(key)) return moneyText(line[key]);
  return String(line[key]);
}

export function buildLedgerPdf({ book, generatedAt, author }: LedgerInput): Promise<Blob> {
  const lines = ledgerLines(book);
  const keys = ledgerColumns(lines);
  const narrow = keys.some(({ key }) => key === "itemAmount");
  const columns: PdfColumn[] = keys.map(({ key, header }) =>
    key === "description"
      ? { label: header, flex: 1 }
      : {
          label: header,
          width: (narrow ? WITH_ITEM_AMOUNT[key] : undefined) ?? WIDTHS[key],
          ...(isMoney(key) ? { align: "right" as const } : {}),
          // Right-aligned figures would touch the Deskripsi text that follows.
          ...(key === "itemAmount" ? { gap: 14 } : {}),
        },
  );
  return renderPdf({
    title: ledgerTitle(book),
    meta: [ledgerPeriod(book)],
    columns,
    rows: lines.map((line) => ({
      cells: keys.map(({ key }) => cellText(line, key)),
      emphasis: line.kind === "summary",
      detail: line.kind === "detail",
    })),
    generated: `Dibuat ${formatDateTime(generatedAt)} oleh ${author}`,
    landscape: true,
    fontSize: 7.5,
  });
}
