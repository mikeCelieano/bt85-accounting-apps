import { type ApiErrorKey, isErrorKey, messageFor } from "./errors";

export type ApiError = { key: ApiErrorKey; message: string };
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

export type RawError = {
  name?: unknown;
  message?: unknown;
  code?: unknown;
  status?: unknown;
  details?: unknown;
};

export function ok<T>(data: T): ApiResult<T> {
  return { ok: true, data };
}

export function fail(key: ApiErrorKey): { ok: false; error: ApiError } {
  return { ok: false, error: { key, message: messageFor(key) } };
}

const NETWORK_NAMES = new Set([
  "AbortError",
  "TimeoutError",
  "AuthRetryableFetchError",
  "FunctionsFetchError",
  "FunctionsRelayError",
]);
const NETWORK_MESSAGE =
  /failed to fetch|fetch failed|networkerror|network request failed|network error|load failed|timed out|timeout|aborted|econnreset|econnrefused|enotfound|eai_again|etimedout|und_err|offline/i;
// Gateway and availability answers: the request may not have been processed, so a resend is the right reaction.
const RETRYABLE_STATUS = new Set([0, 502, 503, 504]);

/**
 * True when the request failed before the server could answer (offline, DNS, timeout, gateway down).
 * Server answers, including rejections, are never network errors.
 */
export function isNetworkError(err: unknown): boolean {
  if (err === null || err === undefined) return false;
  if (typeof err === "string") return NETWORK_MESSAGE.test(err);
  if (typeof err !== "object") return false;

  const e = err as RawError;
  if (isErrorKey(e.message)) return false;
  if (typeof e.status === "number" && RETRYABLE_STATUS.has(e.status)) return true;
  if (typeof e.code === "string" && e.code !== "") return false;
  if (typeof e.name === "string" && NETWORK_NAMES.has(e.name)) return true;

  const text = [e.name, e.message, e.details].filter((part) => typeof part === "string").join(" ");
  if (NETWORK_MESSAGE.test(text)) return true;
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

export function toApiError(err: unknown, status?: number): ApiError {
  const raw: RawError = err !== null && typeof err === "object" ? (err as RawError) : { message: err };
  const withStatus = status === undefined ? raw : { ...raw, status };

  if (isErrorKey(raw.message)) return fail(raw.message).error;
  if (isNetworkError(withStatus)) return fail("network").error;
  if (status === 401 || (typeof raw.code === "string" && raw.code.startsWith("PGRST30"))) {
    return fail("not_authenticated").error;
  }
  if (raw.code === "42501") return fail("forbidden").error;
  return fail("unknown").error;
}
