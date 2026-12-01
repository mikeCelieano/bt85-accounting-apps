import type { ToneKind } from "@/components/ui";
import type { CashBookRowFields, EntryKind } from "@/lib/api";

export type Movement = CashBookRowFields["movement"];

export const KIND_LABEL: Record<EntryKind, string> = {
  inflow: "Pemasukan",
  outflow: "Pengeluaran",
  transfer: "Transfer",
};

export const KIND_TONE: Record<EntryKind, ToneKind> = {
  inflow: "in",
  outflow: "out",
  transfer: "transfer",
};

export const MOVEMENT_LABEL: Record<Movement, string> = {
  inflow: "Pemasukan",
  outflow: "Pengeluaran",
  transfer_in: "Transfer masuk",
  transfer_out: "Transfer keluar",
};

export const NEEDS_INTERNET = "Butuh internet untuk tindakan ini.";

/** What deleting an entry does, said before the person confirms. */
export const DELETE_CONSEQUENCE =
  "Catatan tidak lagi dihitung di saldo dan laporan. Catatan tetap tersimpan di riwayat dan bisa dipulihkan manager.";
