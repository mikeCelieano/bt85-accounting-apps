import {
  messageFor,
  type EntryKind,
  type EntryListRow,
  type ProposedChanges,
  type ReferenceCategory,
  type ReferenceData,
  type ReferenceItem,
  type ReferenceSubcategory,
} from "@/lib/api";
import type { OutboxItem, OutboxPayload, OutboxSummary } from "@/features/offline/outbox";
import { isIsoDate } from "@/lib/format";

export type FormValues = {
  date: string;
  /** The kas of a Pemasukan or Pengeluaran, or the source kas of a Transfer. */
  accountId: string;
  destinationId: string;
  categoryId: string;
  subcategoryId: string;
  amount: number | null;
  note: string;
  isInOut: boolean;
  /** Only for an outflow whose rincian is per employee. */
  employeeId: string;
  /** Only for a Pembelian outflow whose rincian has an item besides Lainnya. */
  itemId: string;
};

export type FieldName = "date" | "account" | "destination" | "category" | "subcategory" | "item" | "employee" | "amount";
export type FormErrors = Partial<Record<FieldName, string>>;

/** `min` is the staff window start from the server; managers have no lower limit (`min` is null). */
export type DateRules = { today: string; min: string | null };

export const NOTE_MAX = 500;
export const REASON_MAX = 500;

export function emptyValues(date: string): FormValues {
  return { date, accountId: "", destinationId: "", categoryId: "", subcategoryId: "", amount: null, note: "", isInOut: false, employeeId: "", itemId: "" };
}

export function valuesFromEntry(row: EntryListRow): FormValues {
  return {
    date: row.entry_date,
    accountId: row.account_id,
    destinationId: row.counter_account_id ?? "",
    categoryId: row.category_id ?? "",
    subcategoryId: row.subcategory_id ?? "",
    amount: row.amount,
    note: row.note ?? "",
    isInOut: row.is_in_out,
    employeeId: row.employee_id ?? "",
    itemId: row.item_id ?? "",
  };
}

export function valuesFromOutbox(item: OutboxItem): FormValues {
  const payload = item.payload;
  const base = { ...emptyValues(payload.entry_date), amount: payload.amount, note: payload.note ?? "" };
  if ("source_account_id" in payload) {
    return { ...base, accountId: payload.source_account_id, destinationId: payload.destination_account_id };
  }
  return {
    ...base,
    accountId: payload.account_id,
    categoryId: payload.category_id,
    subcategoryId: payload.subcategory_id,
    isInOut: "is_in_out" in payload ? Boolean(payload.is_in_out) : false,
    employeeId: "employee_id" in payload ? (payload.employee_id ?? "") : "",
    itemId: "item_id" in payload ? (payload.item_id ?? "") : "",
  };
}

/** Whether the chosen rincian asks for an employee. A list saved by an older version has no such flag. */
export function isPerEmployee(data: ReferenceData, categoryId: string, subcategoryId: string): boolean {
  const sub = findCategory(data, categoryId)?.subcategories.find((item) => item.id === subcategoryId);
  return sub?.per_employee === true;
}

export function findSubcategory(data: ReferenceData, categoryId: string, subcategoryId: string): ReferenceSubcategory | undefined {
  return findCategory(data, categoryId)?.subcategories.find((item) => item.id === subcategoryId);
}

export function findItem(data: ReferenceData, categoryId: string, subcategoryId: string, itemId: string): ReferenceItem | undefined {
  return findSubcategory(data, categoryId, subcategoryId)?.items?.find((item) => item.id === itemId);
}

/** Whether the chosen rincian has items to pick from besides Lainnya. A list saved by an older version has no items. */
export function asksItem(data: ReferenceData, categoryId: string, subcategoryId: string): boolean {
  return (findSubcategory(data, categoryId, subcategoryId)?.items ?? []).some((item) => item.code !== "OTHERS");
}

/** A rincian that asks for no item is saved with its Lainnya, so the entry does not depend on the server default alone. */
export function withDefaultItem(kind: EntryKind, values: FormValues, data: ReferenceData): FormValues {
  if (kind !== "outflow" || asksItem(data, values.categoryId, values.subcategoryId)) return values;
  const fallback = findSubcategory(data, values.categoryId, values.subcategoryId)?.items?.find((item) => item.code === "OTHERS");
  return fallback && fallback.id !== values.itemId ? { ...values, itemId: fallback.id } : values;
}

/** The item an entry already has stays pickable on its own rincian after it was archived. */
export function withEntryItem(data: ReferenceData, row: EntryListRow): ReferenceData {
  if (!row.item_id || !row.item_name || !row.category_id || !row.subcategory_id) return data;
  const items = findSubcategory(data, row.category_id, row.subcategory_id)?.items;
  if (!items || items.some((item) => item.id === row.item_id)) return data;
  const others = items.findIndex((item) => item.code === "OTHERS");
  const at = others < 0 ? items.length : others;
  const next = [...items.slice(0, at), { id: row.item_id, name: row.item_name, code: row.item_code }, ...items.slice(at)];
  return {
    ...data,
    categories: data.categories.map((category) =>
      category.id === row.category_id
        ? { ...category, subcategories: category.subcategories.map((sub) => (sub.id === row.subcategory_id ? { ...sub, items: next } : sub)) }
        : category,
    ),
  };
}

/** What is wrong with the date right now, as the field should say it; null when it can be saved. */
export function validate(kind: EntryKind, values: FormValues, rules: DateRules, reference?: ReferenceData): FormErrors {
  const errors: FormErrors = {};
  if (!isIsoDate(values.date)) errors.date = "Isi tanggal.";
  else if (values.date > rules.today) errors.date = messageFor("future_date");
  else if (rules.min && values.date < rules.min) errors.date = messageFor("outside_window");

  if (!values.accountId) errors.account = "Pilih kas.";

  if (kind === "transfer") {
    if (!values.destinationId) errors.destination = "Pilih kas tujuan.";
    else if (values.destinationId === values.accountId) errors.destination = "Kas asal dan kas tujuan harus berbeda.";
  } else if (!values.categoryId) {
    errors.category = "Pilih kategori.";
  } else if (!values.subcategoryId) {
    errors.subcategory = "Pilih rincian.";
  } else if (kind === "outflow" && reference) {
    if (asksItem(reference, values.categoryId, values.subcategoryId) && !findItem(reference, values.categoryId, values.subcategoryId, values.itemId)) {
      errors.item = messageFor("item_required");
    }
    if (isPerEmployee(reference, values.categoryId, values.subcategoryId) && !values.employeeId) errors.employee = messageFor("employee_required");
  }

  if (values.amount === null || values.amount <= 0) errors.amount = "Isi jumlah uang.";
  return errors;
}

const FIELD_OF: Partial<Record<keyof FormValues, FieldName>> = {
  date: "date",
  accountId: "account",
  destinationId: "destination",
  categoryId: "category",
  subcategoryId: "subcategory",
  employeeId: "employee",
  itemId: "item",
  amount: "amount",
};

/** Typing in a field clears that field's message. */
export function withoutErrors(errors: FormErrors, patch: Partial<FormValues>): FormErrors {
  const next = { ...errors };
  for (const key of Object.keys(patch) as (keyof FormValues)[]) {
    const field = FIELD_OF[key];
    if (field) delete next[field];
  }
  return next;
}

const FIELD_ORDER: FieldName[] = ["date", "account", "destination", "amount", "category", "subcategory", "item", "employee"];

export function firstInvalid(errors: FormErrors): FieldName | null {
  return FIELD_ORDER.find((field) => errors[field]) ?? null;
}

/** Staff record only today directly; any other date inside their window goes to a manager as a proposal. */
export function needsProposal(role: "staff" | "manager", date: string, today: string): boolean {
  return role === "staff" && date !== "" && date !== today;
}

const cleanNote = (note: string): string | null => (note.trim() === "" ? null : note.trim());

/** Callers validate first, so `amount` is a positive number here. */
export function toPayload(kind: EntryKind, values: FormValues, id: string): OutboxPayload {
  const base = { id, entry_date: values.date, amount: values.amount ?? 0, note: cleanNote(values.note) };
  if (kind === "transfer") {
    return { ...base, source_account_id: values.accountId, destination_account_id: values.destinationId };
  }
  const entry = { ...base, account_id: values.accountId, category_id: values.categoryId, subcategory_id: values.subcategoryId };
  return kind === "outflow" ? { ...entry, is_in_out: values.isInOut, employee_id: values.employeeId || null, item_id: values.itemId || null } : entry;
}

export function findCategory(data: ReferenceData, categoryId: string): ReferenceCategory | undefined {
  return data.categories.find((category) => category.id === categoryId);
}

export function summaryNames(kind: EntryKind, values: FormValues, data: ReferenceData): OutboxSummary {
  const name = (id: string) => data.accounts.find((account) => account.id === id)?.name ?? "";
  const category = kind === "transfer" ? undefined : findCategory(data, values.categoryId);
  const item = kind === "outflow" ? findItem(data, values.categoryId, values.subcategoryId, values.itemId) : undefined;
  return {
    category: category?.name ?? null,
    subcategory: category?.subcategories.find((sub) => sub.id === values.subcategoryId)?.name ?? null,
    account: name(values.accountId),
    counter_account: kind === "transfer" ? name(values.destinationId) : null,
    employee: kind === "outflow" && values.employeeId ? (data.employees ?? []).find((item) => item.id === values.employeeId)?.name ?? null : null,
    item: item?.name ?? null,
    item_code: item?.code ?? null,
  };
}

/** Only the fields that differ from the entry as it is now; the server refuses a request that changes nothing. */
export function proposedChanges(kind: EntryKind, row: EntryListRow, values: FormValues): ProposedChanges {
  const changes: ProposedChanges = {};
  if (values.date !== row.entry_date) changes.entry_date = values.date;
  if (values.amount !== null && values.amount !== row.amount) changes.amount = values.amount;
  if (cleanNote(values.note) !== (row.note === null || row.note.trim() === "" ? null : row.note.trim())) {
    changes.note = cleanNote(values.note);
  }
  if (kind === "transfer") {
    if (values.accountId !== row.account_id) changes.source_account_id = values.accountId;
    if (values.destinationId !== row.counter_account_id) changes.destination_account_id = values.destinationId;
    return changes;
  }
  if (values.accountId !== row.account_id) changes.account_id = values.accountId;
  if (values.categoryId !== row.category_id) changes.category_id = values.categoryId;
  if (values.subcategoryId !== row.subcategory_id) changes.subcategory_id = values.subcategoryId;
  if (kind === "outflow" && values.isInOut !== row.is_in_out) changes.is_in_out = values.isInOut;
  if (kind === "outflow" && values.employeeId !== (row.employee_id ?? "")) changes.employee_id = values.employeeId || null;
  if (kind === "outflow" && values.itemId !== (row.item_id ?? "")) changes.item_id = values.itemId || null;
  return changes;
}

/** With only one other kas to move money to, the person need not pick it. */
export function soleDestination(data: ReferenceData, sourceId: string): string {
  const others = data.accounts.filter((account) => account.id !== sourceId);
  return others.length === 1 ? others[0].id : "";
}
