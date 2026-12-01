import {
  callRpc,
  DATE_PATTERN,
  invalidRequest,
  REPORT_TIMEOUT_MS,
  UUID_PATTERN,
} from "./request";
import type { ApiResult } from "./result";
import type {
  CompanyProfile,
  Customer,
  CustomerDetail,
  Invoice,
  InvoiceCursor,
  InvoiceListFilter,
  InvoiceListPage,
  InvoiceSettings,
  InvoiceSigner,
  MarkInvoicePaidPayload,
  SaveCompanyProfilePayload,
  SaveCustomerPayload,
  SaveInvoicePayload,
  UnmarkInvoicePaidPayload,
  VoidInvoicePayload,
} from "./types";

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
const MAX_SEARCH_LENGTH = 100;

const isUuid = (value: string) => UUID_PATTERN.test(value);
const isDate = (value: string) => DATE_PATTERN.test(value);
const isCursor = (cursor: InvoiceCursor) =>
  isDate(cursor.invoice_date) && cursor.number.length > 0 && Number.isFinite(cursor.grand_total) && Number.isInteger(cursor.rank);

export function listCustomers(includeArchived = false): Promise<ApiResult<Customer[]>> {
  return callRpc<Customer[]>("list_customers", { p_include_archived: includeArchived });
}

/** `data` is null when the customer does not exist. */
export async function getCustomer(id: string): Promise<ApiResult<CustomerDetail | null>> {
  if (!isUuid(id)) return invalidRequest();
  return callRpc<CustomerDetail | null>("get_customer", { p_id: id });
}

export function saveCustomer(payload: SaveCustomerPayload): Promise<ApiResult<Customer>> {
  return callRpc<Customer>("save_customer", {
    p_id: payload.id ?? null,
    p_expected_version: payload.expected_version ?? null,
    p_name: payload.name,
    p_address: payload.address,
    p_phone: payload.phone,
    p_note: payload.note ?? null,
  });
}

export function setCustomerActive(id: string, active: boolean): Promise<ApiResult<Customer>> {
  return callRpc<Customer>("set_customer_active", { p_id: id, p_active: active });
}

/** Fails with `in_use` once an invoice refers to the customer; archive it instead. */
export function deleteCustomer(id: string): Promise<ApiResult<void>> {
  return callRpc<void>("delete_customer", { p_id: id });
}

export function getInvoiceSettings(): Promise<ApiResult<InvoiceSettings>> {
  return callRpc<InvoiceSettings>("get_invoice_settings");
}

export function saveCompanyProfile(payload: SaveCompanyProfilePayload): Promise<ApiResult<CompanyProfile>> {
  return callRpc<CompanyProfile>(
    "save_company_profile",
    {
      p_expected_version: payload.expected_version ?? null,
      p_name: payload.name,
      p_address: payload.address,
      p_phone: payload.phone ?? null,
      p_email: payload.email ?? null,
      p_logo_data_url: payload.logo_data_url ?? null,
    },
    REPORT_TIMEOUT_MS,
  );
}

/** Saves the signed-in manager's own signature; `imageDataUrl` is a PNG or JPEG data URL of at most 307,200 characters. */
export function saveSignature(imageDataUrl: string): Promise<ApiResult<InvoiceSigner>> {
  return callRpc<InvoiceSigner>("save_signature", { p_image_data_url: imageDataUrl }, REPORT_TIMEOUT_MS);
}

/** Removes the signed-in manager's own signature. */
export function deleteSignature(): Promise<ApiResult<void>> {
  return callRpc<void>("delete_signature");
}

/** `data` is null when the manager has no signature. */
export async function getSignature(userId: string): Promise<ApiResult<string | null>> {
  if (!isUuid(userId)) return invalidRequest();
  return callRpc<string | null>("get_signature", { p_user_id: userId }, REPORT_TIMEOUT_MS);
}

/** Without `expected_version` this creates the invoice (a resend with the same `id` returns the stored one). */
export function saveInvoice(payload: SaveInvoicePayload): Promise<ApiResult<Invoice>> {
  const { header } = payload;
  return callRpc<Invoice>("save_invoice", {
    p_id: payload.id,
    p_expected_version: payload.expected_version ?? null,
    p_header: {
      customer_id: header.customer_id,
      invoice_date: header.invoice_date,
      due_date: header.due_date,
      signed_by: header.signed_by,
      discount_enabled: header.discount_enabled ?? false,
      discount_type: header.discount_type ?? null,
      discount_percent: header.discount_percent ?? null,
      discount_input: header.discount_input ?? null,
      tax_enabled: header.tax_enabled ?? false,
      shipping_enabled: header.shipping_enabled ?? false,
      shipping_amount: header.shipping_amount ?? null,
      note: header.note ?? null,
    },
    p_items: payload.items.map((item) => ({
      description: item.description,
      unit: item.unit ?? null,
      quantity: item.quantity,
      unit_price: item.unit_price,
    })),
  });
}

/** `data` is null when the invoice does not exist. */
export async function getInvoice(id: string): Promise<ApiResult<Invoice | null>> {
  if (!isUuid(id)) return invalidRequest();
  return callRpc<Invoice | null>("get_invoice", { p_id: id });
}

export async function listInvoices(filter: InvoiceListFilter = {}): Promise<ApiResult<InvoiceListPage>> {
  if (filter.customer_id !== undefined && !isUuid(filter.customer_id)) return invalidRequest();
  if ([filter.from, filter.to].some((date) => date !== undefined && !isDate(date))) return invalidRequest();
  if (filter.cursor && !isCursor(filter.cursor)) return invalidRequest();

  const limit = Math.min(Math.max(Math.trunc(filter.limit ?? DEFAULT_PAGE_SIZE), 1), MAX_PAGE_SIZE);
  const term = filter.search?.trim().slice(0, MAX_SEARCH_LENGTH);
  return callRpc<InvoiceListPage>("list_invoices", {
    p_from: filter.from ?? null,
    p_to: filter.to ?? null,
    p_customer_id: filter.customer_id ?? null,
    p_status: filter.status ?? null,
    p_search: term ? term : null,
    p_limit: limit,
    p_cursor: filter.cursor ?? null,
    p_sort: filter.sort ?? "date_desc",
  });
}

export function voidInvoice(payload: VoidInvoicePayload): Promise<ApiResult<Invoice>> {
  return callRpc<Invoice>("void_invoice", {
    p_id: payload.id,
    p_expected_version: payload.expected_version,
    p_reason: payload.reason,
  });
}

/** Fails with `invoice_paid` when already paid; a paid invoice cannot be edited or cancelled until unmarked. */
export async function markInvoicePaid(payload: MarkInvoicePaidPayload): Promise<ApiResult<Invoice>> {
  if (payload.paid_on && !isDate(payload.paid_on)) return invalidRequest();
  return callRpc<Invoice>("mark_invoice_paid", {
    p_id: payload.id,
    p_expected_version: payload.expected_version,
    p_paid_on: payload.paid_on ?? null,
  });
}

export function unmarkInvoicePaid(payload: UnmarkInvoicePaidPayload): Promise<ApiResult<Invoice>> {
  return callRpc<Invoice>("unmark_invoice_paid", { p_id: payload.id, p_expected_version: payload.expected_version });
}
