import { getSupabase } from "@/lib/supabase/client";
import {
  callRpc,
  DATE_PATTERN,
  invalidRequest,
  request,
  TIMESTAMP_PATTERN,
  UUID_PATTERN,
} from "./request";
import { ok, type ApiResult } from "./result";
import type {
  CreateInflowPayload,
  CreateOutflowPayload,
  CreateTransferPayload,
  EntryCursor,
  EntryHistoryItem,
  EntryKind,
  EntryListFilter,
  EntryListPage,
  EntryListRow,
  EntryRow,
  InflowRow,
  OutflowRow,
  RestoreEntryPayload,
  SimilarEntryQuery,
  TransferRow,
  UpdateInflowPayload,
  UpdateOutflowPayload,
  UpdateTransferPayload,
  VoidEntryPayload,
} from "./types";

/** Resending the same `id` after a lost response returns the stored row instead of creating a duplicate. */
export function createInflow(payload: CreateInflowPayload): Promise<ApiResult<InflowRow>> {
  return callRpc<InflowRow>("create_inflow", {
    p_id: payload.id,
    p_entry_date: payload.entry_date,
    p_account_id: payload.account_id,
    p_category_id: payload.category_id,
    p_subcategory_id: payload.subcategory_id,
    p_amount: payload.amount,
    p_note: payload.note ?? null,
  });
}

/** With lines the entry takes the rincian and item of line 1 and keeps no employee. */
function lineArgs(payload: CreateOutflowPayload) {
  const lines = payload.lines ?? null;
  const first = lines?.[0];
  return {
    p_subcategory_id: first ? first.subcategory_id : payload.subcategory_id,
    p_employee_id: first ? null : (payload.employee_id ?? null),
    p_item_id: first ? (first.item_id ?? null) : (payload.item_id ?? null),
    p_lines: lines,
  };
}

/** Resending the same `id` with the same lines returns the stored entry; the same `id` with other lines is `duplicate_id`. */
export function createOutflow(payload: CreateOutflowPayload): Promise<ApiResult<OutflowRow>> {
  return callRpc<OutflowRow>("create_outflow", {
    p_id: payload.id,
    p_entry_date: payload.entry_date,
    p_account_id: payload.account_id,
    p_category_id: payload.category_id,
    p_amount: payload.amount,
    p_note: payload.note ?? null,
    p_is_in_out: payload.is_in_out ?? false,
    ...lineArgs(payload),
  });
}

export function createTransfer(payload: CreateTransferPayload): Promise<ApiResult<TransferRow>> {
  return callRpc<TransferRow>("create_transfer", {
    p_id: payload.id,
    p_entry_date: payload.entry_date,
    p_source_account_id: payload.source_account_id,
    p_destination_account_id: payload.destination_account_id,
    p_amount: payload.amount,
    p_note: payload.note ?? null,
  });
}

export function updateInflow(payload: UpdateInflowPayload): Promise<ApiResult<InflowRow>> {
  return callRpc<InflowRow>("update_inflow", {
    p_id: payload.id,
    p_expected_version: payload.expected_version,
    p_entry_date: payload.entry_date,
    p_account_id: payload.account_id,
    p_category_id: payload.category_id,
    p_subcategory_id: payload.subcategory_id,
    p_amount: payload.amount,
    p_note: payload.note ?? null,
  });
}

export function updateOutflow(payload: UpdateOutflowPayload): Promise<ApiResult<OutflowRow>> {
  return callRpc<OutflowRow>("update_outflow", {
    p_id: payload.id,
    p_expected_version: payload.expected_version,
    p_entry_date: payload.entry_date,
    p_account_id: payload.account_id,
    p_category_id: payload.category_id,
    p_amount: payload.amount,
    p_note: payload.note ?? null,
    p_is_in_out: payload.is_in_out ?? false,
    ...lineArgs(payload),
  });
}

export function updateTransfer(payload: UpdateTransferPayload): Promise<ApiResult<TransferRow>> {
  return callRpc<TransferRow>("update_transfer", {
    p_id: payload.id,
    p_expected_version: payload.expected_version,
    p_entry_date: payload.entry_date,
    p_source_account_id: payload.source_account_id,
    p_destination_account_id: payload.destination_account_id,
    p_amount: payload.amount,
    p_note: payload.note ?? null,
  });
}

export function voidEntry(payload: VoidEntryPayload): Promise<ApiResult<EntryRow>> {
  return callRpc<EntryRow>("void_entry", {
    p_kind: payload.kind,
    p_id: payload.id,
    p_expected_version: payload.expected_version,
    p_reason: payload.reason,
  });
}

export function restoreEntry(payload: RestoreEntryPayload): Promise<ApiResult<EntryRow>> {
  return callRpc<EntryRow>("restore_entry", {
    p_kind: payload.kind,
    p_id: payload.id,
    p_expected_version: payload.expected_version,
  });
}

export function getEntryHistory(kind: EntryKind, id: string): Promise<ApiResult<EntryHistoryItem[]>> {
  return callRpc<EntryHistoryItem[]>("get_entry_history", { p_kind: kind, p_id: id });
}

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 999;
const MAX_SEARCH_LENGTH = 100;

const escapeLike = (term: string) => term.replace(/[\\%_]/g, "\\$&");
const isUuid = (value: string) => UUID_PATTERN.test(value);
const isDate = (value: string) => DATE_PATTERN.test(value);
const isCursor = (cursor: EntryCursor) =>
  isDate(cursor.entry_date) && TIMESTAMP_PATTERN.test(cursor.sort_at) && isUuid(cursor.id);

/** Newest day first, then in the order the entries were recorded (the In-Out total sits above its outflows). */
export async function listEntries(filter: EntryListFilter = {}): Promise<ApiResult<EntryListPage>> {
  const ids = [filter.account_id, filter.category_id, filter.subcategory_id, filter.created_by];
  if (ids.some((id) => id !== undefined && !isUuid(id))) return invalidRequest();
  if ([filter.from, filter.to].some((date) => date !== undefined && !isDate(date))) return invalidRequest();
  if (filter.cursor && !isCursor(filter.cursor)) return invalidRequest();

  const limit = Math.min(Math.max(Math.trunc(filter.limit ?? DEFAULT_PAGE_SIZE), 1), MAX_PAGE_SIZE);
  const kinds = filter.kind === undefined ? [] : Array.isArray(filter.kind) ? filter.kind : [filter.kind];
  const term = filter.search?.trim().slice(0, MAX_SEARCH_LENGTH);

  const result = await request((signal) => {
    let query = getSupabase().from("entry_list").select("*");
    if (filter.from) query = query.gte("entry_date", filter.from);
    if (filter.to) query = query.lte("entry_date", filter.to);
    if (kinds.length > 0) query = query.in("kind", kinds);
    if (filter.account_id) {
      query = query.or(`account_id.eq.${filter.account_id},counter_account_id.eq.${filter.account_id}`);
    }
    if (filter.category_id) query = query.eq("category_id", filter.category_id);
    if (filter.subcategory_id) query = query.eq("subcategory_id", filter.subcategory_id);
    if (filter.subcategory_code) query = query.eq("subcategory_code", filter.subcategory_code);
    if (filter.created_by) query = query.eq("created_by", filter.created_by);
    if (!filter.include_voided) query = query.is("voided_at", null);
    if (term) query = query.ilike("note", `%${escapeLike(term)}%`);
    if (filter.cursor) {
      const { entry_date: day, sort_at: at, id } = filter.cursor;
      query = query.or(
        `entry_date.lt.${day},and(entry_date.eq.${day},sort_at.gt.${at}),and(entry_date.eq.${day},sort_at.eq.${at},id.gt.${id})`,
      );
    }
    return query
      .order("entry_date", { ascending: false })
      .order("sort_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(limit + 1)
      .abortSignal(signal);
  });
  if (!result.ok) return result;

  const fetched = result.data.data as EntryListRow[];
  const rows = fetched.slice(0, limit);
  const last = rows[rows.length - 1];
  const hasMore = fetched.length > limit && last !== undefined;
  return ok({
    rows,
    next_cursor: hasMore ? { entry_date: last.entry_date, sort_at: last.sort_at, id: last.id } : null,
  });
}

/** `data` is null when the entry does not exist or is outside what the caller may see. */
export async function getEntry(kind: EntryKind, id: string): Promise<ApiResult<EntryListRow | null>> {
  if (!isUuid(id)) return invalidRequest();
  const result = await request((signal) =>
    getSupabase().from("entry_list").select("*").eq("kind", kind).eq("id", id).abortSignal(signal).maybeSingle(),
  );
  if (!result.ok) return result;
  return ok((result.data.data as EntryListRow | null) ?? null);
}

/** Same day, kas and amount (and rincian for inflow/outflow, counter kas for transfers): input for the "Tetap simpan?" prompt. */
export async function findSimilarEntries(query: SimilarEntryQuery): Promise<ApiResult<EntryListRow[]>> {
  const idsValid =
    isUuid(query.account_id) &&
    (query.kind === "transfer" ? isUuid(query.counter_account_id) : isUuid(query.subcategory_id));
  if (!idsValid || !isDate(query.entry_date) || !Number.isSafeInteger(query.amount)) return invalidRequest();

  const result = await request((signal) => {
    let builder = getSupabase()
      .from("entry_list")
      .select("*")
      .eq("kind", query.kind)
      .eq("entry_date", query.entry_date)
      .eq("account_id", query.account_id)
      .eq("amount", query.amount)
      .eq("is_in_out_total", false)
      .is("voided_at", null);
    builder =
      query.kind === "transfer"
        ? builder.eq("counter_account_id", query.counter_account_id)
        : builder.eq("subcategory_id", query.subcategory_id);
    return builder.order("sort_at", { ascending: true }).limit(5).abortSignal(signal);
  });
  return result.ok ? ok(result.data.data as EntryListRow[]) : result;
}
