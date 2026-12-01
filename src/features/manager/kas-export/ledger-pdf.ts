import { formatDate, formatDateTime } from "@/lib/format";
import { renderPdf } from "../reports/pdf-kit";
import { LEDGER_HEADERS, ledgerLines, ledgerPeriod, ledgerTitle, moneyText, type LedgerInput } from "./model";

export function buildLedgerPdf({ book, generatedAt, author }: LedgerInput): Promise<Blob> {
  return renderPdf({
    title: ledgerTitle(book),
    meta: [ledgerPeriod(book)],
    columns: [
      { label: LEDGER_HEADERS[0], width: 74 },
      { label: LEDGER_HEADERS[1], width: 54 },
      { label: LEDGER_HEADERS[2], width: 82 },
      { label: LEDGER_HEADERS[3], width: 96 },
      { label: LEDGER_HEADERS[4], flex: 1 },
      { label: LEDGER_HEADERS[5], width: 82 },
      { label: LEDGER_HEADERS[6], width: 78, align: "right" },
      { label: LEDGER_HEADERS[7], width: 78, align: "right" },
      { label: LEDGER_HEADERS[8], width: 82, align: "right" },
    ],
    rows: ledgerLines(book).map((line) => ({
      cells: [
        line.type,
        formatDate(line.date),
        line.category,
        line.detail,
        line.description,
        line.by,
        moneyText(line.inflow),
        moneyText(line.outflow),
        moneyText(line.balance),
      ],
      emphasis: line.kind === "summary",
    })),
    generated: `Dibuat ${formatDateTime(generatedAt)} oleh ${author}`,
    landscape: true,
    fontSize: 7.5,
  });
}
