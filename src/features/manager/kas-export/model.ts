import type { CashBook, CashBookRow } from "@/lib/api";
import { formatDate, formatIDR } from "@/lib/format";

export const LEDGER_HEADERS = ["Tipe", "Tanggal", "Kategori", "Rincian/Sales", "Nama barang", "Deskripsi", "Dicatat oleh", "Masuk", "Keluar", "Saldo"] as const;

export type LedgerInput = { book: CashBook; generatedAt: Date; author: string };

/** One ledger line; `date` is a calendar day and a null amount leaves the cell empty. */
export type LedgerLine = {
  kind: "entry" | "summary";
  type: string;
  date: string;
  category: string;
  detail: string;
  item: string;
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

function entryLine(row: CashBookRow): LedgerLine {
  const transfer = row.movement === "transfer_in" || row.movement === "transfer_out";
  const other = row.counter_account_name ?? "kas lain";
  return {
    kind: "entry",
    type: TYPE[row.movement],
    date: row.entry_date,
    category: transfer ? "Transfer" : (row.category_name ?? ""),
    detail: transfer ? `${row.movement === "transfer_out" ? "ke" : "dari"} ${other}` : (row.sales_by ?? row.subcategory_name ?? ""),
    item: transfer ? "" : (row.item_name ?? ""),
    description: row.note ?? "",
    by: row.created_by_name ?? "Sistem",
    inflow: row.inflow,
    outflow: row.outflow,
    balance: row.balance,
  };
}

const summary = (type: string, date: string, values: Partial<Pick<LedgerLine, "inflow" | "outflow" | "balance">>): LedgerLine => ({
  kind: "summary",
  type,
  date,
  category: "",
  detail: "",
  item: "",
  description: "",
  by: "",
  inflow: values.inflow ?? null,
  outflow: values.outflow ?? null,
  balance: values.balance ?? null,
});

/** Saldo awal, the entries in ledger order, the totals of the period and Saldo akhir. */
export function ledgerLines(book: CashBook): LedgerLine[] {
  return [
    summary("Saldo awal", book.period.from, { balance: book.opening }),
    ...book.rows.map(entryLine),
    summary("Total", book.period.to, { inflow: book.total_in, outflow: book.total_out }),
    summary("Saldo akhir", book.period.to, { balance: book.closing }),
  ];
}

export const ledgerTitle = (book: CashBook) => `Buku Kas: ${book.account.name}`;
export const ledgerPeriod = (book: CashBook) => `Periode: ${formatDate(book.period.from)} sampai ${formatDate(book.period.to)}`;
export const moneyText = (value: number | null) => (value === null ? "" : formatIDR(value));
