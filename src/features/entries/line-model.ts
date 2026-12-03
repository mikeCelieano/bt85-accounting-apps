import type { EntryHistoryLine, EntryLine, OutflowLineInput } from "@/lib/api";
import type { OutboxItem } from "@/features/offline/outbox";
import { formatIDR } from "@/lib/format";

export const MIN_LINES = 2;
export const MAX_LINES = 20;

export type FormLine = { key: string; subcategoryId: string; itemId: string; amount: number | null };

export type LineField = "subcategory" | "item" | "amount";
export type LineErrors = Partial<Record<LineField, string>>;

export type RemovedLine = { line: FormLine; index: number };

/** What a list shows per barang; `item` is null for the default Lainnya, which is never repeated. */
export type LinePart = { subcategoryId: string | null; subcategory: string | null; item: string | null; amount: number };

let sequence = 0;

export function newLine(patch: Partial<Omit<FormLine, "key">> = {}): FormLine {
  sequence += 1;
  return { key: `line-${sequence}`, subcategoryId: "", itemId: "", amount: null, ...patch };
}

export function startLines(first: Partial<Omit<FormLine, "key">>): FormLine[] {
  return [newLine(first), newLine()];
}

const holdsData = (line: FormLine) => line.subcategoryId !== "" || line.itemId !== "" || line.amount !== null;

export function anyLineHoldsData(lines: FormLine[]): boolean {
  return lines.some(holdsData);
}

export function otherLinesHoldData(lines: FormLine[]): boolean {
  return lines.slice(1).some(holdsData);
}

export function addLine(lines: FormLine[]): FormLine[] {
  return lines.length >= MAX_LINES ? lines : [...lines, newLine()];
}

export function patchLine(lines: FormLine[], key: string, patch: Partial<Omit<FormLine, "key">>): FormLine[] {
  return lines.map((line) => (line.key === key ? { ...line, ...patch } : line));
}

/** A list never drops below two barang, so there is nothing to remove then. */
export function removeLine(lines: FormLine[], key: string): { lines: FormLine[]; removed: RemovedLine } | null {
  const index = lines.findIndex((line) => line.key === key);
  if (index < 0 || lines.length <= MIN_LINES) return null;
  return { lines: lines.filter((line) => line.key !== key), removed: { line: lines[index], index } };
}

export function restoreLine(lines: FormLine[], removed: RemovedLine): FormLine[] {
  if (lines.length >= MAX_LINES || lines.some((line) => line.key === removed.line.key)) return lines;
  const at = Math.min(removed.index, lines.length);
  return [...lines.slice(0, at), removed.line, ...lines.slice(at)];
}

export function linesTotal(lines: FormLine[]): number {
  return lines.reduce((sum, line) => sum + (line.amount ?? 0), 0);
}

export function sameLines(a: FormLine[], b: FormLine[]): boolean {
  return a.length === b.length && a.every((line, index) => line.subcategoryId === b[index].subcategoryId && line.itemId === b[index].itemId && line.amount === b[index].amount);
}

export function toLineInputs(lines: FormLine[]): OutflowLineInput[] {
  return lines.map((line) => ({ subcategory_id: line.subcategoryId, item_id: line.itemId || null, amount: line.amount ?? 0 }));
}

export function linesFromEntry(lines: EntryLine[]): FormLine[] {
  return lines.map((line) => newLine({ subcategoryId: line.subcategory_id, itemId: line.item_id, amount: line.amount }));
}

export function partsFromEntry(lines: EntryLine[]): LinePart[] {
  return lines.map((line) => ({
    subcategoryId: line.subcategory_id,
    subcategory: line.subcategory_name,
    item: line.item_is_system ? null : line.item_name,
    amount: line.amount,
  }));
}

/** Names come from the summary saved with the entry, since the lists may not be loaded offline. */
export function partsFromOutbox(queued: OutboxItem): LinePart[] {
  const { payload, summary } = queued;
  const lines = "lines" in payload && payload.lines ? payload.lines : [];
  if (lines.length < MIN_LINES) return [];
  return lines.map((line, index) => {
    const names = summary.lines?.[index];
    return {
      subcategoryId: line.subcategory_id,
      subcategory: names?.subcategory ?? null,
      item: names?.item_code === "OTHERS" ? null : (names?.item ?? null),
      amount: line.amount,
    };
  });
}

export function pruneLineErrors(
  errors: Record<string, LineErrors> | undefined,
  before: FormLine[],
  after: FormLine[],
): Record<string, LineErrors> | undefined {
  if (!errors) return undefined;
  const next: Record<string, LineErrors> = {};
  for (const [key, own] of Object.entries(errors)) {
    const was = before.find((line) => line.key === key);
    const now = after.find((line) => line.key === key);
    if (!was || !now) continue;
    const kept: LineErrors = { ...own };
    if (was.subcategoryId !== now.subcategoryId) {
      delete kept.subcategory;
      delete kept.item;
    }
    if (was.itemId !== now.itemId) delete kept.item;
    if (was.amount !== now.amount) delete kept.amount;
    if (Object.keys(kept).length > 0) next[key] = kept;
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

export type LineNames = {
  subcategory: (id: string) => string;
  /** Null for the default Lainnya of a rincian, which is not repeated. */
  item: (id: string) => string | null;
};

const describePart = (line: EntryHistoryLine, names: LineNames): string => {
  const item = line.item_id ? names.item(line.item_id) : null;
  return `${[names.subcategory(line.subcategory_id), item].filter(Boolean).join(" · ")} ${formatIDR(line.amount)}`;
};

export function describeLines(lines: EntryHistoryLine[], names: LineNames): string[] {
  return lines.map((line, index) => `Barang ${index + 1}: ${describePart(line, names)}.`);
}

const countText = (lines: EntryHistoryLine[]) => (lines.length === 0 ? "satu barang" : `${lines.length} barang`);

export function describeLineChanges(before: EntryHistoryLine[], after: EntryHistoryLine[], names: LineNames): string[] {
  const same = (a: EntryHistoryLine, b: EntryHistoryLine) => a.subcategory_id === b.subcategory_id && a.item_id === b.item_id && a.amount === b.amount;
  if (before.length === after.length && before.every((line, index) => same(line, after[index]))) return [];

  const count = `Daftar barang diubah dari ${countText(before)} menjadi ${countText(after)}.`;
  if (after.length === 0) return [count];
  if (before.length === 0) return [count, ...describeLines(after, names)];

  const sentences: string[] = [];
  if (before.length !== after.length) sentences.push(count);
  const shared = Math.min(before.length, after.length);
  for (let index = 0; index < shared; index++) {
    if (!same(before[index], after[index])) {
      sentences.push(`Barang ${index + 1} diubah dari ${describePart(before[index], names)} menjadi ${describePart(after[index], names)}.`);
    }
  }
  for (let index = shared; index < after.length; index++) sentences.push(`Barang ${index + 1} ditambah: ${describePart(after[index], names)}.`);
  for (let index = shared; index < before.length; index++) sentences.push(`Barang ${index + 1} dihapus: ${describePart(before[index], names)}.`);
  return sentences;
}
