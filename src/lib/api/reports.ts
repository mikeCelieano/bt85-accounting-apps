import { callRpc, REPORT_TIMEOUT_MS } from "./request";
import type { ApiResult } from "./result";
import type {
  CashBook,
  CashBookWithVoided,
  Dashboard,
  FullBackup,
  KasReport,
  KasReportGranularity,
  ReportData,
  TodaySummary,
} from "./types";

/** Ranges are limited to 400 days (`invalid_range`). Manager only. */
export function getDashboard(from: string, to: string): Promise<ApiResult<Dashboard>> {
  return callRpc<Dashboard>("get_dashboard", { p_from: from, p_to: to }, REPORT_TIMEOUT_MS);
}

/**
 * Ledger of one kas with a running balance. Staff may read their own kas from the start of the staff window
 * (`account_not_allowed` / `outside_window` otherwise). With `includeVoided`, cancelled rows come back flagged
 * and without a balance.
 */
export function getCashBook(
  accountId: string,
  from: string,
  to: string,
  options?: { includeVoided?: false },
): Promise<ApiResult<CashBook>>;
export function getCashBook(
  accountId: string,
  from: string,
  to: string,
  options: { includeVoided: true },
): Promise<ApiResult<CashBookWithVoided>>;
export function getCashBook(
  accountId: string,
  from: string,
  to: string,
  options: { includeVoided?: boolean } = {},
): Promise<ApiResult<CashBook | CashBookWithVoided>> {
  return callRpc<CashBook | CashBookWithVoided>(
    "get_cash_book",
    { p_account_id: accountId, p_from: from, p_to: to, p_include_voided: options.includeVoided ?? false },
    REPORT_TIMEOUT_MS,
  );
}

/** Figures of today (WIB) for one kas. Staff: allowed kas only. */
export function getTodaySummary(accountId: string): Promise<ApiResult<TodaySummary>> {
  return callRpc<TodaySummary>("get_today_summary", { p_account_id: accountId });
}

/**
 * One row per day, month or year; one kas or, without `accountId`, all kas. Manager only.
 * Ranges are limited to 400 days, 120 months or 20 years (`invalid_range`).
 */
export function getKasReport(
  granularity: KasReportGranularity,
  from: string,
  to: string,
  accountId: string | null = null,
): Promise<ApiResult<KasReport>> {
  return callRpc<KasReport>(
    "get_kas_report",
    { p_granularity: granularity, p_from: from, p_to: to, p_account_id: accountId },
    REPORT_TIMEOUT_MS,
  );
}

export function getReportData(from: string, to: string): Promise<ApiResult<ReportData>> {
  return callRpc<ReportData>("get_report_data", { p_from: from, p_to: to }, REPORT_TIMEOUT_MS);
}

export function getFullBackup(): Promise<ApiResult<FullBackup>> {
  return callRpc<FullBackup>("get_full_backup", {}, REPORT_TIMEOUT_MS);
}
