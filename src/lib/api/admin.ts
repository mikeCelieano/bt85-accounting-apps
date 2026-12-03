import { getSupabase } from "@/lib/supabase/client";
import { isErrorKey } from "./errors";
import { callRpc } from "./request";
import { fail, ok, toApiError, type ApiError, type ApiResult } from "./result";
import type {
  AccountRow,
  AdminAccount,
  AdminCategory,
  AdminUser,
  AdminUsersRequest,
  CategoryRow,
  AdminEmployee,
  CreateUserPayload,
  ItemRow,
  ResetMode,
  SaveAccountPayload,
  SaveEmployeePayload,
  SaveCategoryPayload,
  SaveItemPayload,
  SaveSubcategoryPayload,
  SubcategoryRow,
  UpdateUserPayload,
} from "./types";

export function listUsersAdmin(): Promise<ApiResult<AdminUser[]>> {
  return callRpc<AdminUser[]>("list_users_admin");
}

export function listAccountsAdmin(): Promise<ApiResult<AdminAccount[]>> {
  return callRpc<AdminAccount[]>("list_accounts_admin");
}

export function listEmployeesAdmin(): Promise<ApiResult<AdminEmployee[]>> {
  return callRpc<AdminEmployee[]>("list_employees_admin");
}

export function saveEmployee(payload: SaveEmployeePayload): Promise<ApiResult<AdminEmployee>> {
  return callRpc<AdminEmployee>("save_employee", {
    p_id: payload.id ?? null,
    p_expected_version: payload.expected_version ?? null,
    p_name: payload.name,
    p_note: payload.note ?? null,
    p_profile_id: payload.profile_id ?? null,
    p_is_active: payload.is_active ?? true,
    p_sales_subcategory_id: payload.sales_subcategory_id ?? null,
    p_clear_sales_link: payload.sales_subcategory_id === null,
    p_incentive_rate: payload.incentive_rate ?? null,
  });
}

/** Only an employee no outflow points at can go; otherwise the answer is `in_use` and the employee can be deactivated instead. */
export function deleteEmployee(id: string): Promise<ApiResult<void>> {
  return callRpc<void>("delete_employee", { p_id: id });
}

export function listCategoriesAdmin(): Promise<ApiResult<AdminCategory[]>> {
  return callRpc<AdminCategory[]>("list_categories_admin");
}

export function saveAccount(payload: SaveAccountPayload): Promise<ApiResult<AccountRow>> {
  return callRpc<AccountRow>("save_account", {
    p_id: payload.id ?? null,
    p_expected_version: payload.expected_version ?? null,
    p_name: payload.name,
    p_opening_balance: payload.opening_balance ?? 0,
    p_is_active: payload.is_active ?? true,
    p_sort_order: payload.sort_order ?? null,
  });
}

export function setDefaultAccount(id: string): Promise<ApiResult<AccountRow>> {
  return callRpc<AccountRow>("set_default_account", { p_id: id });
}

export function deleteAccount(id: string): Promise<ApiResult<void>> {
  return callRpc<void>("delete_account", { p_id: id });
}

export function saveCategory(payload: SaveCategoryPayload): Promise<ApiResult<CategoryRow>> {
  return callRpc<CategoryRow>("save_category", {
    p_id: payload.id ?? null,
    p_expected_version: payload.expected_version ?? null,
    p_kind: payload.kind,
    p_name: payload.name,
    p_report_group: payload.report_group ?? null,
    p_is_active: payload.is_active ?? true,
    p_sort_order: payload.sort_order ?? null,
  });
}

export function deleteCategory(id: string): Promise<ApiResult<void>> {
  return callRpc<void>("delete_category", { p_id: id });
}

export function saveSubcategory(payload: SaveSubcategoryPayload): Promise<ApiResult<SubcategoryRow>> {
  return callRpc<SubcategoryRow>("save_subcategory", {
    p_id: payload.id ?? null,
    p_expected_version: payload.expected_version ?? null,
    p_category_id: payload.category_id,
    p_name: payload.name,
    p_is_active: payload.is_active ?? true,
    p_sort_order: payload.sort_order ?? null,
    p_per_employee: payload.per_employee ?? null,
  });
}

export function deleteSubcategory(id: string): Promise<ApiResult<void>> {
  return callRpc<void>("delete_subcategory", { p_id: id });
}

export function saveItem(payload: SaveItemPayload): Promise<ApiResult<ItemRow>> {
  return callRpc<ItemRow>("save_item", {
    p_id: payload.id ?? null,
    p_expected_version: payload.expected_version ?? null,
    p_subcategory_id: payload.subcategory_id,
    p_name: payload.name,
    p_is_active: payload.is_active ?? true,
    p_sort_order: payload.sort_order ?? null,
  });
}

/** Only an item no outflow points at (voided ones included) can go; otherwise the answer is `in_use` and the item can be archived instead. */
export function deleteItem(id: string): Promise<ApiResult<void>> {
  return callRpc<void>("delete_item", { p_id: id });
}

export function setAccountAccess(
  userId: string,
  accountIds: string[],
): Promise<ApiResult<{ user_id: string; account_ids: string[] }>> {
  return callRpc<{ user_id: string; account_ids: string[] }>("set_account_access", {
    p_user_id: userId,
    p_account_ids: accountIds,
  });
}

type AdminUsersOk = { ok: true; user?: AdminUser; auth_leftovers?: number };
type AdminUsersReply = AdminUsersOk | { ok: false; error?: string };

const ADMIN_USERS_TIMEOUT_MS = 30_000;
const RESET_TIMEOUT_MS = 120_000;

async function failureFromHttpError(error: { name?: string; context?: unknown }): Promise<ApiError> {
  const response = error.context instanceof Response ? error.context : null;
  if (response) {
    try {
      const body = (await response.clone().json()) as { error?: unknown };
      if (isErrorKey(body.error)) return fail(body.error).error;
    } catch {
      // The gateway answers some failures with a body that is not ours.
    }
    if (response.status === 401) return fail("not_authenticated").error;
    if (response.status >= 500) return fail("server_error").error;
  }
  return fail("unknown").error;
}

/** Calls the `admin-users` Edge Function; the caller must be an active manager. */
async function adminUsersCall(body: AdminUsersRequest, timeout = ADMIN_USERS_TIMEOUT_MS): Promise<ApiResult<AdminUsersOk>> {
  try {
    const { data, error } = await getSupabase().functions.invoke<AdminUsersReply>("admin-users", { body, timeout });
    if (error) {
      if (error.name === "FunctionsHttpError") return { ok: false, error: await failureFromHttpError(error) };
      return { ok: false, error: toApiError(error) };
    }
    if (!data) return fail("unknown");
    if (data.ok) return ok(data);
    return fail(isErrorKey(data.error) ? data.error : "unknown");
  } catch (err) {
    return { ok: false, error: toApiError(err) };
  }
}

async function adminUsers(body: AdminUsersRequest): Promise<ApiResult<AdminUser | null>> {
  const result = await adminUsersCall(body);
  return result.ok ? ok(result.data.user ?? null) : result;
}

async function userResult(body: AdminUsersRequest): Promise<ApiResult<AdminUser>> {
  const result = await adminUsers(body);
  if (!result.ok) return result;
  return result.data ? ok(result.data) : fail("unknown");
}

export function createUser(payload: CreateUserPayload): Promise<ApiResult<AdminUser>> {
  return userResult({ action: "create_user", ...payload });
}

export function updateUser(payload: UpdateUserPayload): Promise<ApiResult<AdminUser>> {
  return userResult({ action: "update_user", ...payload });
}

export function setUserActive(userId: string, active: boolean): Promise<ApiResult<AdminUser>> {
  return userResult({ action: "set_active", user_id: userId, active });
}

/** Only an inactive account can be deleted; the profile stays for history and its username is freed. */
export async function deleteUser(userId: string, expectedVersion?: number): Promise<ApiResult<void>> {
  const result = await adminUsers({ action: "delete_user", user_id: userId, expected_version: expectedVersion });
  return result.ok ? ok(undefined) : result;
}

/**
 * Wipes the business data after checking the caller's own password; `confirm` must be the word CONFIRM.
 * `auth_leftovers` counts logins a full reset could not remove (a second full reset removes them).
 */
export async function resetData(mode: ResetMode, password: string, confirm: string): Promise<ApiResult<{ auth_leftovers: number }>> {
  const result = await adminUsersCall({ action: "reset_data", mode, password, confirm }, RESET_TIMEOUT_MS);
  return result.ok ? ok({ auth_leftovers: result.data.auth_leftovers ?? 0 }) : result;
}

export async function resetUserPassword(userId: string, password: string): Promise<ApiResult<void>> {
  const result = await adminUsers({ action: "reset_password", user_id: userId, password });
  return result.ok ? ok(undefined) : result;
}
