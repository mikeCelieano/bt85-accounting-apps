"use client";

import { useCallback, useEffect, useState } from "react";
import {
  listInvoices,
  type ApiError,
  type InvoiceCursor,
  type InvoiceListRow,
  type InvoiceSort,
  type InvoiceStatusFilter,
} from "@/lib/api";

const PAGE_SIZE = 50;

export type InvoiceFilter = {
  from?: string;
  to?: string;
  customerId?: string;
  status?: InvoiceStatusFilter;
  sort?: InvoiceSort;
  search?: string;
};

type Loaded = { id: string; rows: InvoiceListRow[]; cursor: InvoiceCursor | null };

/** Fifty at a time in the chosen sort; a changed filter or sort starts again from the top. */
export function useInvoicePages(filter: InvoiceFilter) {
  const [attempt, setAttempt] = useState(0);
  const id = `${JSON.stringify(filter)}#${attempt}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failure, setFailure] = useState<{ id: string; error: ApiError } | null>(null);
  const [moreError, setMoreError] = useState<ApiError | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listInvoices({
      from: filter.from,
      to: filter.to,
      customer_id: filter.customerId,
      status: filter.status,
      sort: filter.sort,
      search: filter.search,
      limit: PAGE_SIZE,
    }).then((result) => {
      if (cancelled) return;
      setMoreError(null);
      if (result.ok) {
        setFailure(null);
        setLoaded({ id, rows: result.data.rows, cursor: result.data.next_cursor });
      } else {
        setFailure({ id, error: result.error });
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the id encodes every filter field
  }, [id]);

  const current = loaded?.id === id ? loaded : null;
  const error = failure?.id === id ? failure.error : null;

  const loadMore = useCallback(async () => {
    if (!current?.cursor || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    const result = await listInvoices({
      from: filter.from,
      to: filter.to,
      customer_id: filter.customerId,
      status: filter.status,
      sort: filter.sort,
      search: filter.search,
      limit: PAGE_SIZE,
      cursor: current.cursor,
    });
    setLoadingMore(false);
    if (!result.ok) {
      setMoreError(result.error);
      return;
    }
    setLoaded((previous) =>
      previous && previous.id === current.id ? { id: previous.id, rows: [...previous.rows, ...result.data.rows], cursor: result.data.next_cursor } : previous,
    );
  }, [current, filter.customerId, filter.from, filter.search, filter.sort, filter.status, filter.to, loadingMore]);

  const replaceRow = useCallback((row: InvoiceListRow) => {
    setLoaded((previous) => (previous ? { ...previous, rows: previous.rows.map((item) => (item.id === row.id ? row : item)) } : previous));
  }, []);

  const removeRow = useCallback((id: string) => {
    setLoaded((previous) => (previous ? { ...previous, rows: previous.rows.filter((item) => item.id !== id) } : previous));
  }, []);

  return {
    rows: current?.rows ?? [],
    hasMore: Boolean(current?.cursor),
    loading: current === null && error === null,
    error,
    moreError,
    loadingMore,
    loadMore,
    replaceRow,
    removeRow,
    reload: () => setAttempt((value) => value + 1),
  };
}
