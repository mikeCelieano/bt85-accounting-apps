"use client";

import { listInvoices, ok, type ApiResult, type InvoiceCursor, type InvoiceListRow } from "@/lib/api";
import { useApi } from "@/features/manager/use-api";

const PAGE_SIZE = 200;
const MAX_PAGES = 25;

function oldestDueFirst(a: InvoiceListRow, b: InvoiceListRow): number {
  return a.due_date.localeCompare(b.due_date) || a.number.localeCompare(b.number);
}

// The server decides what is overdue; the list has no total or due-date sort, so every page is read and sorted here.
async function loadOverdue(): Promise<ApiResult<InvoiceListRow[]>> {
  const rows: InvoiceListRow[] = [];
  let cursor: InvoiceCursor | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await listInvoices({ status: "overdue", sort: "date_asc", limit: PAGE_SIZE, cursor });
    if (!result.ok) return result;
    rows.push(...result.data.rows);
    cursor = result.data.next_cursor;
    if (!cursor) break;
  }
  return ok(rows.sort(oldestDueFirst));
}

export function useOverdueInvoices() {
  const { data, state, reload } = useApi(loadOverdue, "invoice-overdue");
  return { rows: data ?? null, error: data === undefined && state.status === "error" ? state.error : null, reload };
}
