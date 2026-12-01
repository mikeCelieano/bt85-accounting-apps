import { getSupabase } from "@/lib/supabase/client";
import type { Database } from "@/lib/supabase/database.types";
import { fail, ok, toApiError, type ApiResult, type RawError } from "./result";

export type RpcName = keyof Database["public"]["Functions"];

type RawResponse = {
  data: unknown;
  error: RawError | null;
  status: number;
  count?: number | null;
};

const READ_TIMEOUT_MS = 20_000;
export const REPORT_TIMEOUT_MS = 60_000;

export async function request(
  run: (signal: AbortSignal) => PromiseLike<RawResponse>,
  timeoutMs: number = READ_TIMEOUT_MS,
): Promise<ApiResult<{ data: unknown; count: number | null }>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await run(controller.signal);
    if (response.error) return { ok: false, error: toApiError(response.error, response.status) };
    return ok({ data: response.data, count: response.count ?? null });
  } catch (err) {
    return { ok: false, error: toApiError(err) };
  } finally {
    clearTimeout(timer);
  }
}

export async function callRpc<T>(
  name: RpcName,
  args: Record<string, unknown> = {},
  timeoutMs: number = READ_TIMEOUT_MS,
): Promise<ApiResult<T>> {
  const result = await request(
    (signal) => getSupabase().rpc(name, args as never).abortSignal(signal),
    timeoutMs,
  );
  return result.ok ? ok(result.data.data as T) : result;
}

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T[0-9:.]+(?:Z|[+-]\d{2}:\d{2})$/;

export function invalidRequest() {
  return fail("invalid_request");
}
