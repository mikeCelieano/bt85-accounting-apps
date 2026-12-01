import { callRpc } from "./request";
import type { ApiResult } from "./result";
import type { ReferenceData } from "./types";

export function getReferenceData(): Promise<ApiResult<ReferenceData>> {
  return callRpc<ReferenceData>("get_reference_data");
}

export function markPasswordChanged(): Promise<ApiResult<void>> {
  return callRpc<void>("mark_password_changed");
}
