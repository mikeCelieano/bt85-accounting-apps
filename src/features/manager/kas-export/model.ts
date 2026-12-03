import type { CashBook, CashBookRow } from "@/lib/api";
import { formatDate, formatIDR } from "@/lib/format";

export type LedgerColumnKey = "type" | "date" | "category" | "detail" | "item" | "itemAmount" | "description" | "by" | "inflow" | "outflow" | "balance";
export type LedgerColumn = { key: LedgerColumnKey; header: string };

const COLUMNS: LedgerColumn[] = [
  { key: "type", header: "Tipe" },
  { key: "date", header: "Tanggal" },
  { key: "category", header: "Kategori" },
  { key: "detail", header: "Rincian/Sales" },
  { key: "item", header: "Nama barang" },
  { key: "description", header: "Deskripsi" },
  { key: "by", header: "Dicatat oleh" },
  { key: "inflow", header: "Masuk" },
  { key: "outflow", header: "Keluar" },
  { key: "balance", header: "Saldo" },
];
const ITEM_AMOUNT_COLUMN: LedgerColumn = { key: "itemAmount", header: "Nominal per barang" };

export const LEDGER_HEADERS = COLUMNS.map((column) => column.header);

export type LedgerInput = { book: CashBook; generatedAt: Date; author: string };

/**
 * One ledger line; `date` is a calendar day and a null amount leaves the cell empty. A `detail` line is one barang of
 * the entry above it: its amount sits in `itemAmount`, never in `outflow`, so the Keluar and Total figures stay as they are.
 */
export type LedgerLine = {
  kind: "entry" | "summary" | "detail";
  type: string;
  date: string;
  category: string;
  detail: string;
  item: string;
  itemAmount: number | null;
  description: string;
  by: string;
  inflow: number | null;
  outflow: number | null;
  balance: number | null;
};

const TYPE: Record<CashBookRow["movement"], string> = {
  inflow: "Pemasukan",
  outflow: "Pengeluaran",
  transfer_in: "Transfer masuk",
  transfer_out: "Transfer keluar",
};

const DETAIL_TYPE = "Rincian barang";

/** A list entry reads "n barang" instead of line 1's rincian, which the row only mirrors. */
function entryLine(row: CashBookRow): LedgerLine {
  const transfer = row.movement === "transfer_in" || row.movement === "transfer_out";
  const list = !transfer && row.line_count > 0;
  const other = row.counter_account_name ?? "kas lain";
  return {
    kind: "entry",
    type: TYPE[row.movement],
    date: row.entry_date,
    category: transfer ? "Transfer" : (row.category_name ?? ""),
    detail: transfer ? `${row.movement === "transfer_out" ? "ke" : "dari"} ${other}` : list ? `${row.line_count} barang` : (row.sales_by ?? row.subcategory_name ?? ""),
    item: transfer || list ? "" : (row.item_name ?? ""),
    itemAmount: null,
    description: row.note ?? "",
    by: row.created_by_name ?? "Sistem",
    inflow: row.inflow,
    outflow: row.outflow,
    balance: row.balance,
  };
}

const detailLines = (row: CashBookRow): LedgerLine[] =>
  row.line_count > 0
    ? [...row.lines]
        .sort((a, b) => a.line_no - b.line_no)
        .map((line) => ({
          kind: "detail",
          type: DETAIL_TYPE,
          date: row.entry_date,
          category: row.category_name ?? "",
          detail: line.subcategory_name ?? "",
          item: line.item_is_system ? "" : (line.item_name ?? ""),
          itemAmount: line.amount,
          description: "",
          by: "",
          inflow: null,
          outflow: null,
          balance: null,
        }))
    : [];

const summary = (type: string, date: string, values: Partial<Pick<LedgerLine, "inflow" | "outflow" | "balance">>): LedgerLine => ({
  kind: "summary",
  type,
  date,
  category: "",
  detail: "",
  item: "",
  itemAmount: null,
  description: "",
  by: "",
  inflow: values.inflow ?? null,
  outflow: values.outflow ?? null,
  balance: values.balance ?? null,
});

/** Saldo awal, the entries in ledger order (each list entry followed by its barang), the totals of the period and Saldo akhir. */
export function ledgerLines(book: CashBook): LedgerLine[] {
  return [
    summary("Saldo awal", book.period.from, { balance: book.opening }),
    ...book.rows.flatMap((row) => [entryLine(row), ...detailLines(row)]),
    summary("Total", book.period.to, { inflow: book.total_in, outflow: book.total_out }),
    summary("Saldo akhir", book.period.to, { balance: book.closing }),
  ];
}

export const ledgerColumns = (lines: LedgerLine[]): LedgerColumn[] =>
  lines.some((line) => line.kind === "detail") ? [...COLUMNS.slice(0, 5), ITEM_AMOUNT_COLUMN, ...COLUMNS.slice(5)] : COLUMNS;

export const ledgerTitle = (book: CashBook) => `Buku Kas: ${book.account.name}`;
export const ledgerPeriod = (book: CashBook) => `Periode: ${formatDate(book.period.from)} sampai ${formatDate(book.period.to)}`;
export const moneyText = (value: number | null) => (value === null ? "" : formatIDR(value));
