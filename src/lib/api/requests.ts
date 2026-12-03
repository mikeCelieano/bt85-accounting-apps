import { getSupabase } from "@/lib/supabase/client";
import { callRpc, invalidRequest, request, UUID_PATTERN } from "./request";
import { ok, type ApiResult } from "./result";
import type {
  ChangeRequestFilter,
  ChangeRequestListRow,
  ChangeRequestRow,
  CreateInflowPayload,
  CreateOutflowPayload,
  CreateTransferPayload,
  DecideChangeRequestPayload,
  DecideChangeRequestResult,
  EntryKind,
  ProposedChanges,
  ProposedEntry,
  SubmitChangeRequestPayload,
} from "./types";

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 1000;

export function submitChangeRequest(payload: SubmitChangeRequestPayload): Promise<ApiResult<ChangeRequestRow>> {
  return callRpc<ChangeRequestRow>("submit_change_request", {
    p_id: payload.id,
    p_entry_kind: payload.entry_kind,
    p_entry_id: payload.request_type === "create" ? null : (payload.entry_id ?? null),
    p_request_type: payload.request_type,
    p_proposed_changes: payload.request_type === "void" ? null : dropEmptyLines(payload.proposed_changes ?? null),
    p_reason: payload.reason,
  });
}

/** The server reads a missing `lines` as "keep" and null as "back to one item"; callers say the latter with `[]`. */
function dropEmptyLines(changes: ProposedChanges | null): ProposedChanges | null {
  return changes && Array.isArray(changes.lines) && changes.lines.length === 0 ? { ...changes, lines: null } : changes;
}

/**
 * Staff proposal for a new entry on another date (inside the staff window, before today); a manager approves it.
 * The entry id doubles as the request id, so sending the same payload again returns the stored request.
 */
export function proposeEntry(kind: "inflow", payload: CreateInflowPayload, reason: string): Promise<ApiResult<ChangeRequestRow>>;
export function proposeEntry(kind: "outflow", payload: CreateOutflowPayload, reason: string): Promise<ApiResult<ChangeRequestRow>>;
export function proposeEntry(kind: "transfer", payload: CreateTransferPayload, reason: string): Promise<ApiResult<ChangeRequestRow>>;
export function proposeEntry(kind: EntryKind, payload: ProposedEntry, reason: string): Promise<ApiResult<ChangeRequestRow>> {
  return submitChangeRequest({
    id: payload.id,
    entry_kind: kind,
    request_type: "create",
    proposed_changes: canonicalProposal(kind, payload),
    reason,
  });
}

function canonicalProposal(kind: EntryKind, payload: ProposedEntry): ProposedChanges {
  const base = { id: payload.id, entry_date: payload.entry_date, amount: payload.amount, note: payload.note ?? null };
  if (kind === "transfer") {
    const transfer = payload as CreateTransferPayload;
    return { ...base, source_account_id: transfer.source_account_id, destination_account_id: transfer.destination_account_id };
  }
  const entry = payload as CreateInflowPayload;
  const fields = { ...base, account_id: entry.account_id, category_id: entry.category_id, subcategory_id: entry.subcategory_id };
  if (kind !== "outflow") return fields;
  const outflow = payload as CreateOutflowPayload;
  const lines = outflow.lines ?? null;
  const first = lines?.[0];
  return {
    ...fields,
    ...(first ? { subcategory_id: first.subcategory_id } : {}),
    is_in_out: outflow.is_in_out ?? false,
    employee_id: first ? null : (outflow.employee_id ?? null),
    item_id: first ? (first.item_id ?? null) : (outflow.item_id ?? null),
    ...(first && lines ? { lines } : {}),
  };
}

export function cancelChangeRequest(id: string): Promise<ApiResult<ChangeRequestRow>> {
  return callRpc<ChangeRequestRow>("cancel_change_request", { p_id: id });
}

export function decideChangeRequest(payload: DecideChangeRequestPayload): Promise<ApiResult<DecideChangeRequestResult>> {
  return callRpc<DecideChangeRequestResult>("decide_change_request", {
    p_id: payload.id,
    p_approve: payload.approve,
    p_note: payload.note ?? null,
  });
}

/** Newest first. Staff see only their own requests; managers see all. */
export async function listChangeRequests(filter: ChangeRequestFilter = {}): Promise<ApiResult<ChangeRequestListRow[]>> {
  if ([filter.requested_by, filter.entry_id].some((id) => id !== undefined && !UUID_PATTERN.test(id))) {
    return invalidRequest();
  }
  const limit = Math.min(Math.max(Math.trunc(filter.limit ?? DEFAULT_PAGE_SIZE), 1), MAX_PAGE_SIZE);
  const offset = Math.max(Math.trunc(filter.offset ?? 0), 0);
  const statuses = filter.status === undefined ? [] : Array.isArray(filter.status) ? filter.status : [filter.status];

  const result = await request((signal) => {
    let query = getSupabase().from("change_request_list").select("*");
    if (statuses.length > 0) query = query.in("status", statuses);
    if (filter.entry_kind) query = query.eq("entry_kind", filter.entry_kind);
    if (filter.requested_by) query = query.eq("requested_by", filter.requested_by);
    if (filter.entry_id) query = query.eq("entry_id", filter.entry_id);
    return query
      .order("requested_at", { ascending: false })
      .range(offset, offset + limit - 1)
      .abortSignal(signal);
  });
  return result.ok ? ok(result.data.data as ChangeRequestListRow[]) : result;
}
