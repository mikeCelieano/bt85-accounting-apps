export const INK = "#111827";
export const SOFT = "#4b5563";
export const NAV = "#152036";
export const RULE = "#d5dbe3";
export const FILL = "#eef1f5";
export const VOID = "#991b1b";

export type Column = { label: string; width?: number; flex?: number; align?: "right" };

/** Widths in PDF points; the column without a width takes what is left. */
export const COLUMNS: Column[] = [
  { label: "No", width: 24 },
  { label: "Barang", flex: 1 },
  { label: "Satuan", width: 56 },
  { label: "Jumlah", width: 48, align: "right" },
  { label: "Harga satuan", width: 100, align: "right" },
  { label: "Subtotal", width: 106, align: "right" },
];
