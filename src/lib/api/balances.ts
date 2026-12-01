import { callRpc } from "./request";
import type { ApiResult } from "./result";
import type { AccountBalances } from "./types";

export function getAccountBalances(): Promise<ApiResult<AccountBalances>> {
  return callRpc<AccountBalances>("get_account_balances");
}
