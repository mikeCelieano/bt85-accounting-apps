import type { Database } from "@/lib/supabase/database.types";

/** Dates are `YYYY-MM-DD` (WIB business day); timestamps are ISO 8601 UTC; money is whole rupiah. */
export type UserRole = "staff" | "manager";
export type EntryKind = "inflow" | "outflow" | "transfer";
export type RequestType = "create" | "edit" | "void";
export type RequestStatus = "pending" | "approved" | "rejected" | "cancelled" | "stale";
export type CategoryKind = "inflow" | "outflow";
export type ReportGroup = "revenue" | "other_income" | "cogs" | "opex" | "other_expense";
export type DateRange = { from: string; to: string };

type Table<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];

/** Nama barang of a Pembelian rincian; the one with code `OTHERS` is the default Lainnya. */
export type ReferenceItem = { id: string; name: string; code: "OTHERS" | null };
/** `per_employee` and `items` are missing in a list saved by an older version of the app; read them as false and empty. */
export type ReferenceSubcategory = {
  id: string;
  name: string;
  code: "OTHERS" | null;
  per_employee?: boolean;
  /** Active items, Lainnya last; empty for every rincian outside Pembelian. */
  items?: ReferenceItem[];
};
export type ReferenceEmployee = { id: string; name: string };
export type ReferenceCategory = {
  id: string;
  kind: CategoryKind;
  name: string;
  code: "REVENUE" | "SALES_TO" | "PURCHASE" | "OPERATIONAL" | null;
  subcategories: ReferenceSubcategory[];
};
export type ReferenceAccount = { id: string; name: string; is_default: boolean; can_use: boolean };
/** `employees` is missing in a list saved by an older version of the app; read it as empty. */
export type ReferenceData = { accounts: ReferenceAccount[]; categories: ReferenceCategory[]; employees?: ReferenceEmployee[] };

export type AccountBalance = { id: string; name: string; is_default: boolean; is_active: boolean; balance: number };
export type AccountBalances = { as_of: string; accounts: AccountBalance[] };

type EntryAudit = {
  sort_at: string;
  voided_at: string | null;
  voided_by: string | null;
  void_reason: string | null;
  created_at: string;
  created_by: string | null;
  updated_at: string;
  updated_by: string | null;
  version: number;
};

export type InflowRow = EntryAudit & {
  id: string;
  kind: "inflow";
  entry_date: string;
  account_id: string;
  category_id: string;
  subcategory_id: string;
  amount: number;
  note: string | null;
  is_in_out_total: boolean;
};

/** One line of a multi-line Pembelian; names are null when the caller can no longer read the rincian or item. */
export type EntryLine = {
  line_no: number;
  subcategory_id: string;
  subcategory_name: string | null;
  item_id: string;
  item_name: string | null;
  /** The default Lainnya of the rincian. */
  item_is_system: boolean;
  amount: number;
};

/** A line as sent; a missing item becomes the Lainnya of the rincian. */
export type OutflowLineInput = { subcategory_id: string; item_id?: string | null; amount: number };

export type OutflowRow = EntryAudit & {
  id: string;
  kind: "outflow";
  entry_date: string;
  account_id: string;
  category_id: string;
  subcategory_id: string;
  amount: number;
  note: string | null;
  is_in_out: boolean;
  employee_id: string | null;
  item_id: string | null;
};

export type TransferRow = EntryAudit & {
  id: string;
  kind: "transfer";
  entry_date: string;
  source_account_id: string;
  destination_account_id: string;
  amount: number;
  note: string | null;
};

export type EntryRow = InflowRow | OutflowRow | TransferRow;

/** Row of the `entry_list` view. For transfers `account_*` is the source and `counter_account_*` the destination. */
export type EntryListRow = {
  kind: EntryKind;
  id: string;
  entry_date: string;
  sort_at: string;
  account_id: string;
  account_name: string;
  counter_account_id: string | null;
  counter_account_name: string | null;
  category_id: string | null;
  category_name: string | null;
  category_code: string | null;
  subcategory_id: string | null;
  subcategory_name: string | null;
  subcategory_code: string | null;
  sales_by: string | null;
  amount: number;
  note: string | null;
  is_in_out: boolean;
  is_in_out_total: boolean;
  created_at: string;
  created_by: string | null;
  created_by_name: string | null;
  updated_at: string;
  updated_by: string | null;
  updated_by_name: string | null;
  version: number;
  voided_at: string | null;
  void_reason: string | null;
  has_pending_request: boolean;
  employee_id: string | null;
  employee_name: string | null;
  item_id: string | null;
  item_name: string | null;
  item_code: "OTHERS" | null;
  /** 0 for a single-item entry, otherwise 2 to 20. The entry's own rincian and item are those of line 1. */
  line_count: number;
  /** In line order; empty for a single-item entry. */
  lines: EntryLine[];
};

export type EntryHistoryLine = { line_no: number; subcategory_id: string; item_id: string; amount: number };

/** For an outflow, `old_data` and `new_data` also carry `lines` (`EntryHistoryLine[]`): the list before and after the change. */
export type EntryHistoryItem = {
  id: number;
  action: "INSERT" | "UPDATE" | "DELETE";
  changed_at: string;
  changed_by: string | null;
  changed_by_name: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
};

export type CreateInflowPayload = {
  id: string;
  entry_date: string;
  account_id: string;
  category_id: string;
  subcategory_id: string;
  amount: number;
  note?: string | null;
};

/**
 * `employee_id` is required when the rincian is marked per employee, and ignored otherwise.
 * `item_id` only applies to Pembelian; leave it out for the Lainnya of the rincian.
 * `lines` (Pembelian only): 2 to 20 items that add up to `amount` make the entry a list; it then takes the rincian and
 * item of line 1, keeps no employee, and a list on another kategori is refused (`invalid_lines`). `[]` makes a single
 * item. Left out, a create is a single item and an update keeps the list, as long as amount, rincian and item still match it.
 */
export type CreateOutflowPayload = CreateInflowPayload & {
  is_in_out?: boolean;
  employee_id?: string | null;
  item_id?: string | null;
  lines?: OutflowLineInput[] | null;
};

export type CreateTransferPayload = {
  id: string;
  entry_date: string;
  source_account_id: string;
  destination_account_id: string;
  amount: number;
  note?: string | null;
};

export type UpdateInflowPayload = CreateInflowPayload & { expected_version: number };
export type UpdateOutflowPayload = CreateOutflowPayload & { expected_version: number };
export type UpdateTransferPayload = CreateTransferPayload & { expected_version: number };

export type VoidEntryPayload = { kind: EntryKind; id: string; expected_version: number; reason: string };
export type RestoreEntryPayload = { kind: EntryKind; id: string; expected_version: number };

export type EntryCursor = { entry_date: string; sort_at: string; id: string };

export type EntryListFilter = {
  from?: string;
  to?: string;
  kind?: EntryKind | EntryKind[];
  /** Matches entries on this kas; for transfers either side. */
  account_id?: string;
  category_id?: string;
  subcategory_id?: string;
  /** `OTHERS` selects the Lainnya rincian of every kategori. */
  subcategory_code?: "OTHERS";
  created_by?: string;
  include_voided?: boolean;
  /** Case-insensitive match inside the note. */
  search?: string;
  /** Rows per page, 1–999 (default 50). */
  limit?: number;
  cursor?: EntryCursor | null;
};

export type EntryListPage = { rows: EntryListRow[]; next_cursor: EntryCursor | null };

export type SimilarEntryQuery =
  | { kind: "inflow" | "outflow"; entry_date: string; account_id: string; subcategory_id: string; amount: number }
  | { kind: "transfer"; entry_date: string; account_id: string; counter_account_id: string; amount: number };

export type ProposedChanges = Partial<{
  /** Only on `create` requests: the id the new entry will get. */
  id: string;
  entry_date: string;
  account_id: string;
  category_id: string;
  subcategory_id: string;
  amount: number;
  note: string | null;
  is_in_out: boolean;
  employee_id: string | null;
  /** Without it, an edit that changes the rincian resets the item to the Lainnya of the new rincian. */
  item_id: string | null;
  /** The whole list replaces the current one; `[]` (or null) turns it back into a single item; leaving it out keeps it. */
  lines: OutflowLineInput[] | null;
  source_account_id: string;
  destination_account_id: string;
}>;

/** Full fields of a new entry proposed by staff for a past date (`create` request). */
export type ProposedEntry = CreateInflowPayload | CreateOutflowPayload | CreateTransferPayload;

export type ChangeRequestRow = {
  id: string;
  entry_kind: EntryKind;
  /** Null for `create` requests: the entry does not exist until a manager approves. */
  entry_id: string | null;
  request_type: RequestType;
  /** Full entry fields for `create`, only the changed fields for `edit`, null for `void`. */
  proposed_changes: ProposedChanges | null;
  reason: string;
  status: RequestStatus;
  /** Null for `create` requests. */
  entry_version: number | null;
  requested_by: string;
  requested_at: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_note: string | null;
};

/** Row of the `change_request_list` view; `entry_*` is the entry as it is now, or the proposed entry for `create`. */
export type ChangeRequestListRow = ChangeRequestRow & {
  requested_by_name: string;
  decided_by_name: string | null;
  entry_date: string | null;
  entry_account_id: string | null;
  entry_account_name: string | null;
  entry_counter_account_id: string | null;
  entry_counter_account_name: string | null;
  entry_category_id: string | null;
  entry_category_name: string | null;
  entry_subcategory_id: string | null;
  entry_subcategory_name: string | null;
  entry_amount: number | null;
  entry_note: string | null;
  entry_is_in_out: boolean | null;
  entry_current_version: number | null;
  entry_voided_at: string | null;
  entry_employee_id: string | null;
  entry_employee_name: string | null;
  entry_item_id: string | null;
  entry_item_name: string | null;
  entry_item_code: "OTHERS" | null;
  entry_line_count: number;
  entry_lines: EntryLine[];
  /** The list a request proposes; null when it carries none (`proposed_changes.lines` tells keeping it from dropping it). */
  proposed_lines: EntryLine[] | null;
};

export type SubmitChangeRequestPayload = {
  id: string;
  entry_kind: EntryKind;
  /** Required for `edit` and `void`; must be omitted for `create` (use `proposeEntry`). */
  entry_id?: string | null;
  request_type: RequestType;
  proposed_changes?: ProposedChanges | null;
  reason: string;
};

export type DecideChangeRequestPayload = { id: string; approve: boolean; note?: string | null };
export type DecideChangeRequestResult = { request: ChangeRequestRow; entry: EntryRow | null };

export type ChangeRequestFilter = {
  status?: RequestStatus | RequestStatus[];
  entry_kind?: EntryKind;
  requested_by?: string;
  entry_id?: string;
  limit?: number;
  offset?: number;
};

export type Kpis = {
  revenue: number;
  cogs: number;
  gross_profit: number;
  /** Ratio (0.3456 = 34.56%); null when revenue is 0. */
  gross_margin: number | null;
  opex: number;
  other_income: number;
  other_expense: number;
  net_profit: number;
  total_inflow: number;
  total_outflow: number;
  net_cash_flow: number;
};

export type SeriesPoint = {
  date: string;
  revenue: number;
  cogs: number;
  opex: number;
  net_profit: number;
  total_inflow: number;
  total_outflow: number;
  net_cash_flow: number;
};

export type CategoryTotal = {
  category_id: string;
  name: string;
  code: string | null;
  report_group: ReportGroup;
  amount: number;
};

export type SubcategoryTotal = {
  category_id: string;
  category_name: string;
  subcategory_id: string;
  name: string;
  code: string | null;
  amount: number;
};

export type SalesTotal = { subcategory_id: string; name: string; amount: number };

export type StaffTotal = {
  user_id: string | null;
  name: string;
  total_inflow: number;
  total_outflow: number;
  entries: number;
};

export type Breakdowns = {
  inflow_by_category: CategoryTotal[];
  outflow_by_category: CategoryTotal[];
  inflow_by_subcategory: SubcategoryTotal[];
  outflow_by_subcategory: SubcategoryTotal[];
  sales_by: SalesTotal[];
  by_staff: StaffTotal[];
};

export type Dashboard = {
  period: DateRange;
  /** The window every `previous` figure of this payload covers. */
  previous_period: DateRange;
  kpis: { current: Kpis; previous: Kpis };
  series: SeriesPoint[];
  breakdowns: Breakdowns;
  /** Closing balance of every kas at the end of the period. */
  balances: AccountBalance[];
  /** Entries that name an employee, voided ones left out; largest total first. */
  by_employee: EmployeeTotal[];
  /** Pembelian per item, voided entries left out; largest total first. */
  purchase_by_item: ItemTotal[];
  /** Every Sales TO name with an amount in this or the previous period; largest `amount` first. */
  sales_performance: SalesPerformanceRow[];
  /** Nodes with entries in this period, per kind: category rows, then rincian rows, then item rows (Pembelian only). */
  breakdown: BreakdownRow[];
};

export type SalesPerformanceRow = {
  subcategory_id: string;
  sales_name: string;
  employee_id: string | null;
  employee_name: string | null;
  amount: number;
  /** Entries in this period. */
  count: number;
  previous_amount: number;
  /** Percent in force on the last day of the period; null without a linked employee or while the employee has no rate. */
  rate: number | null;
  /** Whole rupiah, each entry at the rate of its own day; null while the employee has no rate at all. */
  incentive: number | null;
  rate_changed: boolean;
};

export type BreakdownLevel = "category" | "subcategory" | "item";

/**
 * One node of the drill-down. The category rows of a kind add up to `total_inflow` / `total_outflow` of the KPIs, the rincian
 * rows of a category to the category, the item rows of a Pembelian rincian to the rincian. `count` is the number of distinct
 * entries; Pindah Kas and cancelled entries are not in here.
 */
export type BreakdownRow = {
  level: BreakdownLevel;
  kind: CategoryKind;
  category_id: string;
  category_name: string;
  category_code: ReferenceCategory["code"];
  subcategory_id: string | null;
  subcategory_name: string | null;
  item_id: string | null;
  item_name: string | null;
  item_is_system: boolean;
  amount: number;
  count: number;
  previous_amount: number;
  previous_count: number;
};

/** One selection of the breakdown, loaded on demand; `daily` holds only the days with entries. */
export type DashboardFocus = {
  daily: { date: string; amount: number; count: number }[];
  previous_total: number;
  previous_count: number;
  /** Largest first. */
  by_account: { account_id: string; name: string; amount: number; count: number }[];
  /** The biggest entry (its part inside the selection); null when the period has none. */
  largest: { entry_date: string; amount: number; account_name: string } | null;
};

export type ItemTotal = {
  item_id: string;
  item_name: string;
  item_code: "OTHERS" | null;
  subcategory_name: string;
  count: number;
  total: number;
};

export type EmployeeTotal = {
  employee_id: string;
  employee_name: string;
  subcategory_name: string;
  count: number;
  total: number;
};

export type CashBookRowFields = {
  kind: EntryKind;
  movement: "inflow" | "outflow" | "transfer_in" | "transfer_out";
  id: string;
  entry_date: string;
  sort_at: string;
  created_at: string;
  category_id: string | null;
  category_name: string | null;
  category_code: string | null;
  report_group: ReportGroup | null;
  subcategory_id: string | null;
  subcategory_name: string | null;
  subcategory_code: "OTHERS" | "IN_OUT" | null;
  sales_by: string | null;
  /** Transfers: the other kas. */
  counter_account_id: string | null;
  counter_account_name: string | null;
  note: string | null;
  is_in_out: boolean;
  is_in_out_total: boolean;
  inflow: number | null;
  outflow: number | null;
  created_by: string | null;
  created_by_name: string | null;
  employee_id: string | null;
  employee_name: string | null;
  item_id: string | null;
  item_name: string | null;
  item_code: "OTHERS" | null;
  /** 0 for a single-item entry, otherwise 2 to 20. The row's own rincian and item are those of line 1. */
  line_count: number;
  lines: EntryLine[];
  version: number;
  has_pending_request: boolean;
};

export type CashBookRow = CashBookRowFields & {
  /** Kas balance right after this row. */
  balance: number;
  voided_at: null;
  void_reason: null;
};

/** Only returned with `includeVoided`; excluded from every balance and total. */
export type VoidedCashBookRow = CashBookRowFields & {
  balance: null;
  voided_at: string;
  void_reason: string;
};

type CashBookHeader = {
  account: { id: string; name: string };
  period: DateRange;
  opening: number;
  total_in: number;
  total_out: number;
  closing: number;
};

export type CashBook = CashBookHeader & { rows: CashBookRow[] };
export type CashBookWithVoided = CashBookHeader & { rows: (CashBookRow | VoidedCashBookRow)[] };

export type TodaySummarySource = {
  /** Rincian of Pendapatan, or the sales name of Sales TO. */
  label: string;
  category_code: string | null;
  category_name: string;
  subcategory_id: string;
  amount: number;
};

export type TodaySummary = {
  date: string;
  account_id: string;
  /** Revenue inflows of today except the In-Out total. */
  setoran: number;
  in_out: number;
  /** setoran + in_out. */
  pendapatan: number;
  pengeluaran: number;
  transfer_masuk: number;
  transfer_keluar: number;
  /** Kas balance at the end of today. */
  saldo_akhir: number;
  /** Adds up to `setoran`. */
  by_source: TodaySummarySource[];
};

export type KasReportGranularity = "day" | "month" | "year";

export type KasReportFigures = {
  opening: number;
  setoran: number;
  in_out: number;
  pendapatan: number;
  /** Inflows of categories grouped as other income. */
  pendapatan_lain: number;
  pengeluaran: number;
  hpp: number;
  biaya_operasional: number;
  /** Outflows of categories grouped as other expense. */
  beban_lain: number;
  laba_kotor: number;
  laba_bersih: number;
  /** Ratio (0.3456 = 34.56%); null when pendapatan is 0. */
  margin_laba_kotor: number | null;
  transfer_masuk: number;
  transfer_keluar: number;
  closing: number;
};

export type KasReportRow = KasReportFigures & {
  /** First day of the day, month or year. */
  period_start: string;
  /** Last day of the period; the first and last rows only cover the requested dates. */
  period_end: string;
};

export type KasReport = {
  granularity: KasReportGranularity;
  period: DateRange;
  /** Null when the report covers all kas. */
  account: { id: string; name: string } | null;
  rows: KasReportRow[];
  /** `opening` is the first row's, `closing` the last row's. */
  totals: KasReportFigures;
};

export type ReportDay = {
  date: string;
  revenue: number;
  cogs: number;
  gross_profit: number;
  opex: number;
  other_income: number;
  other_expense: number;
  net_profit: number;
  total_inflow: number;
  total_outflow: number;
  net_cash_flow: number;
};

export type ReportMonth = Omit<ReportDay, "date"> & { month: string };

export type ReportBalance = {
  id: string;
  name: string;
  opening: number;
  total_inflow: number;
  total_outflow: number;
  transfers_in: number;
  transfers_out: number;
  closing: number;
};

export type ReportInflow = {
  id: string;
  entry_date: string;
  account_name: string;
  category_name: string;
  subcategory_name: string;
  sales_by: string | null;
  amount: number;
  note: string | null;
  is_in_out_total: boolean;
  created_by_name: string | null;
};

export type ReportOutflow = {
  id: string;
  entry_date: string;
  account_name: string;
  category_name: string;
  subcategory_name: string;
  amount: number;
  note: string | null;
  is_in_out: boolean;
  created_by_name: string | null;
  item_id: string | null;
  item_name: string | null;
  item_code: "OTHERS" | null;
  /** 0 for a single-item entry; the entry's own rincian and item are those of line 1, so a report splits by `lines`. */
  line_count: number;
  lines: EntryLine[];
};

export type ReportTransfer = {
  id: string;
  entry_date: string;
  source_account_name: string;
  destination_account_name: string;
  amount: number;
  note: string | null;
  created_by_name: string | null;
};

export type ReportData = {
  period: DateRange;
  generated_at: string;
  kpis: Kpis;
  by_day: ReportDay[];
  by_month: ReportMonth[];
  breakdowns: Breakdowns;
  balances: ReportBalance[];
  inflows: ReportInflow[];
  outflows: ReportOutflow[];
  transfers: ReportTransfer[];
};

export type FullBackup = {
  generated_at: string;
  timezone: string;
  profiles: Table<"profiles">[];
  accounts: Table<"accounts">[];
  account_access: Table<"account_access">[];
  categories: Table<"categories">[];
  subcategories: Table<"subcategories">[];
  items: Table<"items">[];
  inflows: Table<"inflows">[];
  outflows: Table<"outflows">[];
  /** One row per line of a list entry; `outflow_id` points into `outflows`. */
  outflow_lines: Table<"outflow_lines">[];
  transfers: Table<"transfers">[];
  change_requests: Table<"change_requests">[];
  customers: Table<"customers">[];
  employees: Table<"employees">[];
  /** Per employee, oldest first; a null `effective_from` is the first rate, which counts from the beginning. */
  employee_incentive_rates: Table<"employee_incentive_rates">[];
  /** At most one row; the logo image is not part of the export. */
  company_profile: Omit<Table<"company_profile">, "id" | "logo_data_url">[];
  invoices: Table<"invoices">[];
  invoice_items: Table<"invoice_items">[];
  audit_log: {
    id: number;
    table_name: string;
    row_id: string;
    action: "INSERT" | "UPDATE" | "DELETE";
    old_data: Record<string, unknown> | null;
    new_data: Record<string, unknown> | null;
    changed_by: string | null;
    changed_at: string;
  }[];
};

export type AdminUser = {
  user_id: string;
  username: string;
  name: string;
  phone_number: string | null;
  email: string | null;
  role: UserRole;
  note: string | null;
  is_active: boolean;
  /** Only managers can sign; a manager with this off never appears as a signer. */
  signs_invoices: boolean;
  has_signature: boolean;
  password_changed_at: string | null;
  created_at: string;
  updated_at: string;
  version: number;
  account_ids: string[];
};

export type AdminAccount = {
  id: string;
  name: string;
  opening_balance: number;
  is_default: boolean;
  is_active: boolean;
  sort_order: number;
  version: number;
  balance: number;
  in_use: boolean;
};

export type AdminItem = {
  id: string;
  name: string;
  code: "OTHERS" | null;
  is_system: boolean;
  is_active: boolean;
  sort_order: number;
  version: number;
  /** An outflow points at it, voided ones included; such an item can only be archived. */
  in_use: boolean;
};

export type AdminSubcategory = {
  id: string;
  name: string;
  code: "OTHERS" | "IN_OUT" | null;
  is_system: boolean;
  is_active: boolean;
  per_employee: boolean;
  sort_order: number;
  version: number;
  in_use: boolean;
  /** Ordered like the form; empty for every rincian outside Pembelian. */
  items: AdminItem[];
};

export type AdminCategory = {
  id: string;
  kind: CategoryKind;
  name: string;
  code: "REVENUE" | "SALES_TO" | "PURCHASE" | "OPERATIONAL" | null;
  report_group: ReportGroup;
  is_system: boolean;
  is_active: boolean;
  sort_order: number;
  version: number;
  in_use: boolean;
  subcategories: AdminSubcategory[];
};

/** Omit `id` and `expected_version` to create. */
export type SaveAccountPayload = {
  id?: string | null;
  expected_version?: number | null;
  name: string;
  opening_balance?: number;
  is_active?: boolean;
  sort_order?: number | null;
};

export type SaveCategoryPayload = {
  id?: string | null;
  expected_version?: number | null;
  kind: CategoryKind;
  name: string;
  report_group?: ReportGroup | null;
  is_active?: boolean;
  sort_order?: number | null;
};

export type SaveSubcategoryPayload = {
  id?: string | null;
  expected_version?: number | null;
  category_id: string;
  name: string;
  is_active?: boolean;
  sort_order?: number | null;
  /** Only for an outflow rincian; leave out to keep the current setting. */
  per_employee?: boolean | null;
};

/** Omit `id` and `expected_version` to create; the rincian cannot be changed afterwards. */
export type SaveItemPayload = {
  id?: string | null;
  expected_version?: number | null;
  subcategory_id: string;
  name: string;
  is_active?: boolean;
  sort_order?: number | null;
};

export type AdminEmployee = {
  id: string;
  name: string;
  note: string | null;
  profile_id: string | null;
  profile_username: string | null;
  profile_name: string | null;
  is_active: boolean;
  version: number;
  in_use: boolean;
  /** The Sales TO name this employee is linked to; at most one employee per name. */
  sales_subcategory_id: string | null;
  sales_name: string | null;
  /** Percent in force today; null while no rate was ever set. */
  incentive_rate: number | null;
  /** The day the current rate started; null for the first rate, which counts from the beginning. */
  rate_since: string | null;
  previous_rate: number | null;
};

export type SaveEmployeePayload = {
  id?: string | null;
  expected_version?: number | null;
  name: string;
  note?: string | null;
  profile_id?: string | null;
  is_active?: boolean;
  /** Leave out to keep the link, give a Sales TO rincian to link it, null to remove the link. */
  sales_subcategory_id?: string | null;
  /** Percent from 0 to 100, at most two decimals. Leave out to keep the rate; a different one starts today. */
  incentive_rate?: number | null;
};

export type AccountRow = Table<"accounts">;
export type CategoryRow = Table<"categories">;
export type SubcategoryRow = Table<"subcategories">;
export type ItemRow = Table<"items">;

export type CreateUserPayload = {
  username: string;
  name: string;
  phone_number?: string | null;
  email?: string | null;
  role: UserRole;
  note?: string | null;
  password: string;
  account_ids?: string[];
  /** Default true. */
  signs_invoices?: boolean;
};

/** Only the fields present are changed; `phone_number`, `email` and `note` accept null to clear. */
export type UpdateUserPayload = {
  user_id: string;
  expected_version?: number;
  username?: string;
  name?: string;
  phone_number?: string | null;
  email?: string | null;
  role?: UserRole;
  note?: string | null;
  account_ids?: string[];
  signs_invoices?: boolean;
};

export type AdminUsersRequest =
  | ({ action: "create_user" } & CreateUserPayload)
  | ({ action: "update_user" } & UpdateUserPayload)
  | { action: "set_active"; user_id: string; active: boolean }
  | { action: "reset_password"; user_id: string; password: string }
  | { action: "delete_user"; user_id: string; expected_version?: number }
  | { action: "reset_data"; mode: ResetMode; password: string; confirm: string };

/** `transactions` clears the business data; `full` also removes the other accounts, the company profile and the signatures. */
export type ResetMode = "transactions" | "full";

export type InvoiceStatus = "active" | "void";
/** Derived by the server: overdue means active, unpaid and past the due date (WIB); it is never stored. */
export type InvoicePaymentStatus = "unpaid" | "overdue" | "paid" | "void";
export type DiscountType = "percent" | "amount";

export type Customer = {
  id: string;
  name: string;
  address: string;
  phone: string;
  note: string | null;
  is_active: boolean;
  version: number;
  created_at: string;
  updated_at: string;
  invoice_count: number;
};

export type CustomerInvoiceSummary = {
  id: string;
  number: string;
  invoice_date: string;
  grand_total: number;
  status: InvoiceStatus;
  payment_status: InvoicePaymentStatus;
  paid_on: string | null;
};

/** The customer plus its five latest invoices, newest first. */
export type CustomerDetail = Customer & { recent_invoices: CustomerInvoiceSummary[] };

/** Omit `id` to create; an update needs `id` and the `expected_version` it was loaded with. */
export type SaveCustomerPayload = {
  id?: string | null;
  expected_version?: number | null;
  name: string;
  address: string;
  phone: string;
  note?: string | null;
};

export type CompanyProfile = {
  name: string;
  address: string;
  phone: string | null;
  email: string | null;
  /** PNG or JPEG data URL, at most 409,600 characters. */
  logo_data_url: string | null;
  version: number;
  updated_at: string;
};

export type InvoiceSigner = { user_id: string; name: string; has_signature: boolean };

/** `company` is null until the profile has been saved once. */
export type InvoiceSettings = { company: CompanyProfile | null; managers: InvoiceSigner[] };

/** Omit `expected_version` for the first save of the profile. A null logo removes the logo. */
export type SaveCompanyProfilePayload = {
  expected_version?: number | null;
  name: string;
  address: string;
  phone?: string | null;
  email?: string | null;
  logo_data_url?: string | null;
};

export type InvoiceItem = {
  position: number;
  description: string;
  unit: string | null;
  quantity: number;
  unit_price: number;
  line_total: number;
};

/** Header, totals and items as stored; customer, company and signer fields are snapshots taken on save. */
export type Invoice = {
  id: string;
  number: string;
  invoice_date: string;
  due_date: string;
  customer_id: string;
  customer_name: string;
  customer_address: string;
  customer_phone: string;
  company_name: string;
  company_address: string;
  company_phone: string | null;
  signed_by: string;
  signer_name: string;
  discount_enabled: boolean;
  discount_type: DiscountType | null;
  discount_percent: number | null;
  discount_input: number | null;
  tax_enabled: boolean;
  /** 11 when PPN is on, 0 when off. */
  tax_rate: number;
  shipping_enabled: boolean;
  shipping_amount: number;
  note: string | null;
  subtotal: number;
  discount_amount: number;
  tax_base: number;
  tax_amount: number;
  grand_total: number;
  status: InvoiceStatus;
  payment_status: InvoicePaymentStatus;
  /** Set together with `paid_at` and `paid_by` while the invoice is marked paid. */
  paid_on: string | null;
  paid_at: string | null;
  paid_by: string | null;
  paid_by_name: string | null;
  void_reason: string | null;
  voided_at: string | null;
  voided_by: string | null;
  voided_by_name: string | null;
  created_at: string;
  created_by: string | null;
  created_by_name: string | null;
  updated_at: string;
  updated_by: string | null;
  version: number;
  items: InvoiceItem[];
};

export type InvoiceHeaderInput = {
  customer_id: string;
  invoice_date: string;
  due_date: string;
  signed_by: string;
  discount_enabled?: boolean;
  discount_type?: DiscountType | null;
  /** 0 < p <= 100, rounded to 2 decimals. */
  discount_percent?: number | null;
  /** Whole rupiah, more than 0 and at most the subtotal. */
  discount_input?: number | null;
  tax_enabled?: boolean;
  shipping_enabled?: boolean;
  shipping_amount?: number | null;
  note?: string | null;
};

export type InvoiceItemInput = {
  description: string;
  unit?: string | null;
  /** More than 0, rounded to 2 decimals. */
  quantity: number;
  unit_price: number;
};

/**
 * `id` comes from the client; saving the same `id` again without `expected_version` returns the stored
 * invoice. To edit, pass the `expected_version` the invoice was loaded with.
 */
export type SaveInvoicePayload = {
  id: string;
  expected_version?: number | null;
  header: InvoiceHeaderInput;
  items: InvoiceItemInput[];
};

export type InvoiceListRow = {
  id: string;
  number: string;
  invoice_date: string;
  due_date: string;
  customer_id: string;
  customer_name: string;
  grand_total: number;
  status: InvoiceStatus;
  payment_status: InvoicePaymentStatus;
  paid_on: string | null;
  version: number;
  created_at: string;
  voided_at: string | null;
};

/** Opaque: pass back the `next_cursor` of the page before, with the same filter and sort. */
export type InvoiceCursor = { invoice_date: string; number: string; grand_total: number; rank: number };

/** `unpaid` includes the overdue ones; leave undefined for every status. */
export type InvoiceStatusFilter = "unpaid" | "overdue" | "paid" | "void";

/** `status` lists overdue first, then unpaid, paid and cancelled; ties go to the newest invoice. */
export type InvoiceSort = "date_desc" | "date_asc" | "total_desc" | "total_asc" | "status";

export type InvoiceListFilter = {
  from?: string;
  to?: string;
  customer_id?: string;
  status?: InvoiceStatusFilter;
  /** Default `date_desc`. */
  sort?: InvoiceSort;
  /** Matches the invoice number or the customer name. */
  search?: string;
  /** 1 to 200, default 50. */
  limit?: number;
  cursor?: InvoiceCursor | null;
};

/** Rows come in the requested sort; `next_cursor` is null on the last page. */
export type InvoiceListPage = { rows: InvoiceListRow[]; next_cursor: InvoiceCursor | null };

export type VoidInvoicePayload = { id: string; expected_version: number; reason: string };

/** `paid_on` defaults to today; it must fall between the invoice date and today. */
export type MarkInvoicePaidPayload = { id: string; expected_version: number; paid_on?: string | null };

export type UnmarkInvoicePaidPayload = { id: string; expected_version: number };
