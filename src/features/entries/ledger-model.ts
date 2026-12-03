import type { ComboOption } from "@/components/ui";
import type { OutboxItem } from "@/features/offline/outbox";
import type { CashBookRow, ChangeRequestListRow, EntryKind, VoidedCashBookRow } from "@/lib/api";
import type { Movement } from "./labels";
import { partsFromEntry, partsFromOutbox, type LinePart } from "./line-model";

export type CashBookEntry = CashBookRow | VoidedCashBookRow;

type Common = {
  key: string;
  kind: EntryKind;
  movement: Movement;
  /** `YYYY-MM-DD`. */
  date: string;
  categoryId: string | null;
  category: string | null;
  subcategoryId: string | null;
  /** The rincian, or the sales name of Sales TO. */
  detail: string | null;
  /** For transfers: the kas on the other side. */
  otherKas: string | null;
  note: string | null;
  recordedBy: string | null;
  recordedAt: string | null;
  /** Always positive. */
  amount: number;
  /** Positive for money into this kas, negative for money out of it. */
  signed: number;
  isInOut: boolean;
  isInOutTotal: boolean;
  /** The item of a Pembelian outflow; null for Lainnya, which the line leaves out. */
  itemName: string | null;
  /** The employee an outflow was for. */
  employee: string | null;
  /** Empty for a single item. */
  parts: LinePart[];
};

export type EntryLine = Common & {
  source: "entry";
  row: CashBookEntry;
  sortAt: string;
  balance: number | null;
  voided: boolean;
  voidReason: string | null;
  pendingRequest: boolean;
};

/** The staff member's own `create` request that a manager has not decided yet. */
export type ProposalLine = Common & { source: "proposal"; request: ChangeRequestListRow };

/** An entry saved on this device that the server has not confirmed. */
export type OutboxLine = Common & { source: "outbox"; item: OutboxItem; failure: string | null };

export type LedgerLine = EntryLine | ProposalLine | OutboxLine;

/** Proposals and unsent entries are always seen from the kas they leave. */
const movementOfKind = (kind: EntryKind): Movement => (kind === "transfer" ? "transfer_out" : kind);

export function entryLine(row: CashBookEntry): EntryLine {
  const signed = row.inflow !== null ? row.inflow : -(row.outflow ?? 0);
  return {
    source: "entry",
    key: `${row.kind}:${row.id}:${row.movement}`,
    kind: row.kind,
    movement: row.movement,
    date: row.entry_date,
    categoryId: row.category_id,
    category: row.category_name,
    subcategoryId: row.subcategory_id,
    detail: row.sales_by ?? row.subcategory_name,
    otherKas: row.counter_account_name,
    note: row.note,
    recordedBy: row.created_by_name,
    recordedAt: row.created_at,
    amount: Math.abs(signed),
    signed,
    isInOut: row.is_in_out,
    isInOutTotal: row.is_in_out_total,
    itemName: row.item_code === "OTHERS" ? null : row.item_name,
    employee: row.employee_name,
    parts: partsFromEntry(row.lines ?? []),
    row,
    sortAt: row.sort_at,
    balance: row.balance,
    voided: row.voided_at !== null,
    voidReason: row.void_reason,
    pendingRequest: row.has_pending_request,
  };
}

export function proposalLine(request: ChangeRequestListRow): ProposalLine {
  const amount = request.entry_amount ?? request.proposed_changes?.amount ?? 0;
  const transfer = request.entry_kind === "transfer";
  return {
    source: "proposal",
    key: `proposal:${request.id}`,
    kind: request.entry_kind,
    movement: movementOfKind(request.entry_kind),
    date: request.entry_date ?? request.proposed_changes?.entry_date ?? "",
    categoryId: request.entry_category_id,
    category: request.entry_category_name,
    subcategoryId: request.entry_subcategory_id,
    detail: request.entry_subcategory_name,
    otherKas: transfer ? request.entry_counter_account_name : null,
    note: request.entry_note,
    recordedBy: request.requested_by_name,
    recordedAt: request.requested_at,
    amount,
    signed: request.entry_kind === "inflow" ? amount : -amount,
    isInOut: request.entry_is_in_out ?? false,
    isInOutTotal: false,
    itemName: request.entry_item_code === "OTHERS" ? null : request.entry_item_name,
    employee: request.entry_employee_name,
    parts: partsFromEntry(request.entry_lines ?? []),
    request,
  };
}

export function outboxLine(item: OutboxItem, recordedBy: string): OutboxLine {
  const { payload, summary } = item;
  const transfer = item.kind === "transfer";
  const category = "category_id" in payload ? payload : null;
  return {
    source: "outbox",
    key: `outbox:${item.id}`,
    kind: item.kind,
    movement: movementOfKind(item.kind),
    date: payload.entry_date,
    categoryId: category?.category_id ?? null,
    category: summary.category,
    subcategoryId: category?.subcategory_id ?? null,
    detail: summary.subcategory,
    otherKas: transfer ? summary.counter_account : null,
    note: payload.note ?? null,
    recordedBy,
    recordedAt: item.created_at,
    amount: payload.amount,
    signed: item.kind === "inflow" ? payload.amount : -payload.amount,
    isInOut: "is_in_out" in payload && Boolean(payload.is_in_out),
    isInOutTotal: false,
    itemName: summary.item_code === "OTHERS" ? null : (summary.item ?? null),
    employee: summary.employee ?? null,
    parts: partsFromOutbox(item),
    item,
    failure: item.status === "failed" ? item.error : null,
  };
}

/** Where the money went or came from: "Kategori / Rincian", or the other kas of a transfer. */
export function placeText(line: LedgerLine): string {
  if (line.kind === "transfer") return `${line.movement === "transfer_in" ? "Dari" : "Ke"} ${line.otherKas ?? "kas lain"}`;
  if (line.parts.length > 1) return `${line.category ?? "Pembelian"} · ${line.parts.length} barang`;
  const place =[line.category, line.detail].filter(Boolean).join(" / ");
  const names = [line.itemName, line.employee].filter(Boolean).join(" · ");
  // The no-break space keeps the dot with the name when the line wraps.
  return names ? `${place} · ${names}` : place;
}

export type KindFilter = "all" | EntryKind;
export type LedgerFilters = { kind: KindFilter; categoryId: string; subcategoryId: string; search: string };

export const NO_FILTERS: LedgerFilters = { kind: "all", categoryId: "", subcategoryId: "", search: "" };

export function activeFilterCount(filters: LedgerFilters, showVoided: boolean): number {
  return [filters.kind !== "all", filters.categoryId !== "", filters.subcategoryId !== "", showVoided].filter(Boolean).length;
}

const fold = (text: string) => text.toLocaleLowerCase("id");

/** The entry's own rincian mirrors Barang 1 only, so a list is found by every rincian on it. */
const rincianIds = (line: LedgerLine): (string | null)[] => (line.parts.length > 0 ? line.parts.map((part) => part.subcategoryId) : [line.subcategoryId]);

export function matchesFilters(line: LedgerLine, filters: LedgerFilters): boolean {
  if (filters.kind !== "all" && line.kind !== filters.kind) return false;
  if (filters.categoryId && line.categoryId !== filters.categoryId) return false;
  if (filters.subcategoryId && !rincianIds(line).includes(filters.subcategoryId)) return false;
  const term = fold(filters.search.trim());
  if (term === "") return true;
  const names = line.parts.flatMap((part) => [part.subcategory, part.item]);
  const haystack = [line.category, line.detail, line.itemName, ...names, line.employee, line.otherKas, line.note, line.recordedBy].filter(Boolean).join(" ");
  return fold(haystack).includes(term);
}

export type LedgerSortId = "tanggal" | "nominal";
export type LedgerSort = { id: LedgerSortId; dir: "asc" | "desc" };

export const DEFAULT_SORT: LedgerSort = { id: "tanggal", dir: "desc" };

const timeKey = (line: LedgerLine) => `${line.date}|${line.source === "entry" ? line.sortAt : (line.recordedAt ?? "")}`;

/** Own proposals and unsent entries stay on top; the ledger rows follow in the chosen order. */
export function orderLines(lines: LedgerLine[], sort: LedgerSort): LedgerLine[] {
  const pinned = lines.filter((line) => line.source !== "entry").sort((a, b) => timeKey(b).localeCompare(timeKey(a)));
  const factor = sort.dir === "asc" ? 1 : -1;
  const entries = lines
    .filter((line) => line.source === "entry")
    .sort((a, b) => {
      const byTime = timeKey(a).localeCompare(timeKey(b));
      const primary = sort.id === "nominal" ? a.signed - b.signed : byTime;
      return factor * primary || -byTime;
    });
  return [...pinned, ...entries];
}

function distinct(lines: LedgerLine[], id: (line: LedgerLine) => string | null, label: (line: LedgerLine) => string | null) {
  const seen = new Map<string, string>();
  for (const line of lines) {
    const key = id(line);
    const name = label(line);
    if (key && name && !seen.has(key)) seen.set(key, name);
  }
  return [...seen].sort((a, b) => a[1].localeCompare(b[1], "id"));
}

export function categoryOptions(lines: LedgerLine[]): { value: string; label: string }[] {
  return distinct(lines, (line) => line.categoryId, (line) => line.category).map(([value, label]) => ({ value, label }));
}

/** Rincian that occur in the month; with no kategori chosen, the kategori name tells equal names apart. */
export function rincianOptions(lines: LedgerLine[], categoryId: string): ComboOption[] {
  const scoped = categoryId ? lines.filter((line) => line.categoryId === categoryId) : lines;
  const seen = new Map<string, { label: string; category: string | null }>();
  for (const line of scoped) {
    const found = line.parts.length > 0 ? line.parts.map((part) => ({ id: part.subcategoryId, name: part.subcategory })) : [{ id: line.subcategoryId, name: line.detail }];
    for (const { id, name } of found) {
      if (id && name && !seen.has(id)) seen.set(id, { label: name, category: line.category });
    }
  }
  return [...seen]
    .sort((a, b) => a[1].label.localeCompare(b[1].label, "id"))
    .map(([value, { label, category }]) => ({ value, label, description: categoryId ? undefined : (category ?? undefined) }));
}
