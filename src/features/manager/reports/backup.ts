import type { FullBackup } from "@/lib/api";
import { todayWIB } from "@/lib/format";
import { addTable, DATE_FORMAT, DATE_TIME_FORMAT, dayCell, IDR_FORMAT, momentCell, newWorkbook, toBlob, type Column } from "./excel";

const LABELS: Record<string, string> = {
  id: "ID",
  user_id: "ID pengguna",
  username: "Username",
  name: "Nama",
  phone_number: "Nomor HP",
  signs_invoices: "Ikut tanda tangan invoice",
  deleted_at: "Akun dihapus pada",
  deleted_by: "Akun dihapus oleh (ID)",
  email: "Email",
  role: "Peran",
  note: "Catatan",
  is_active: "Aktif",
  password_changed_at: "Password diganti",
  created_at: "Dibuat",
  created_by: "Dibuat oleh (ID)",
  updated_at: "Diubah",
  updated_by: "Diubah oleh (ID)",
  version: "Versi",
  opening_balance: "Saldo awal",
  is_default: "Kas utama",
  sort_order: "Urutan",
  account_id: "ID kas",
  kind: "Jenis",
  code: "Kode",
  report_group: "Masuk laporan sebagai",
  is_system: "Data wajib",
  category_id: "ID kategori",
  subcategory_id: "ID rincian",
  per_employee: "Per karyawan",
  employee_id: "ID karyawan",
  item_id: "ID barang",
  profile_id: "ID akun",
  entry_date: "Tanggal",
  amount: "Jumlah",
  is_in_out_total: "Total In-Out otomatis",
  is_in_out: "Transaksi In-Out",
  sort_at: "Urutan waktu",
  voided_at: "Dibatalkan",
  voided_by: "Dibatalkan oleh (ID)",
  void_reason: "Alasan batal",
  source_account_id: "ID kas asal",
  destination_account_id: "ID kas tujuan",
  entry_kind: "Jenis catatan",
  entry_id: "ID catatan",
  request_type: "Jenis permintaan",
  proposed_changes: "Perubahan diminta",
  reason: "Alasan",
  status: "Status",
  entry_version: "Versi catatan",
  requested_by: "Diminta oleh (ID)",
  requested_at: "Diminta",
  decided_by: "Diputuskan oleh (ID)",
  decided_at: "Diputuskan",
  decision_note: "Catatan keputusan",
  table_name: "Tabel",
  row_id: "ID baris",
  action: "Tindakan",
  old_data: "Data lama",
  new_data: "Data baru",
  changed_by: "Diubah oleh (ID)",
  changed_at: "Waktu perubahan",
  address: "Alamat",
  phone: "Telepon",
  number: "No. Invoice",
  invoice_date: "Tanggal invoice",
  due_date: "Jatuh tempo",
  customer_id: "ID customer",
  customer_name: "Nama customer",
  customer_address: "Alamat customer",
  customer_phone: "Telepon customer",
  company_name: "Nama perusahaan",
  company_address: "Alamat perusahaan",
  company_phone: "Telepon perusahaan",
  signed_by: "Penanda tangan (ID)",
  signer_name: "Nama penanda tangan",
  discount_enabled: "Pakai diskon",
  discount_type: "Jenis diskon",
  discount_percent: "Diskon (%)",
  discount_input: "Diskon nominal",
  tax_enabled: "Pakai PPN",
  tax_rate: "PPN (%)",
  shipping_enabled: "Pakai ongkos kirim",
  shipping_amount: "Ongkos kirim",
  subtotal: "Subtotal",
  discount_amount: "Diskon",
  tax_base: "Dasar pajak",
  tax_amount: "PPN",
  grand_total: "Grand total",
  invoice_id: "ID invoice",
  position: "No. urut",
  description: "Nama barang",
  unit: "Satuan",
  quantity: "Jumlah",
  unit_price: "Harga satuan",
  line_total: "Subtotal barang",
  paid_on: "Tanggal lunas",
  paid_at: "Ditandai lunas",
  paid_by: "Ditandai lunas oleh (ID)",
  paid_by_name: "Ditandai lunas oleh",
  outflow_id: "ID catatan",
  line_no: "No. urut",
  account_name: "Kas",
  subcategory_name: "Rincian",
  item_name: "Nama barang",
  sales_subcategory_id: "ID nama sales",
  sales_name: "Nama di Sales TO",
  incentive_rate: "Insentif (%)",
  employee_name: "Karyawan",
  rate: "Rate (%)",
  effective_from: "Berlaku sejak",
};

// Entry sheets say "dihapus"; invoice sheets keep "dibatalkan" for the same columns.
const ENTRY_LABELS: Record<string, string> = {
  voided_at: "Dihapus pada",
  voided_by: "Dihapus oleh (ID)",
  void_reason: "Alasan menghapus",
};

const MONEY_KEYS = new Set([
  "amount", "opening_balance", "discount_input", "shipping_amount", "subtotal", "discount_amount", "tax_base", "tax_amount",
  "grand_total", "unit_price", "line_total",
]);
const VALUE_LABELS: Record<string, string> = { active: "Aktif", void: "Dibatalkan", percent: "Persen", amount: "Nominal" };
const MOMENT_KEYS = new Set([
  "created_at", "updated_at", "sort_at", "voided_at", "password_changed_at", "requested_at", "decided_at", "changed_at", "paid_at", "deleted_at",
]);
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_KEYS = new Set(["entry_date", "invoice_date", "due_date", "paid_on", "effective_from"]);

type Sheet = { name: string; rows: Record<string, unknown>[]; keys: string[]; labels?: Record<string, string> };

/** The rate in force on the day of the backup: the latest one that has started, the first rate (no date) counting from the beginning. */
function currentRates(backup: FullBackup): Map<string, number> {
  const today = todayWIB(new Date(backup.generated_at));
  const latest = new Map<string, { since: string; rate: number }>();
  for (const row of backup.employee_incentive_rates) {
    const since = row.effective_from ?? "";
    if (since > today) continue;
    const known = latest.get(row.employee_id);
    if (!known || since >= known.since) latest.set(row.employee_id, { since, rate: row.rate });
  }
  return new Map([...latest].map(([employeeId, { rate }]) => [employeeId, rate]));
}

function lineRows(backup: FullBackup): Record<string, unknown>[] {
  const outflows = new Map(backup.outflows.map((outflow) => [outflow.id, outflow]));
  const accounts = new Map(backup.accounts.map((account) => [account.id, account.name]));
  const subcategories = new Map(backup.subcategories.map((sub) => [sub.id, sub.name]));
  const items = new Map(backup.items.map((item) => [item.id, item.name]));
  const rows = backup.outflow_lines.flatMap((line) => {
    const outflow = outflows.get(line.outflow_id);
    if (!outflow) return [];
    const order = `${outflow.entry_date} ${outflow.sort_at} ${outflow.id} ${String(line.line_no).padStart(2, "0")}`;
    const row = {
      ...line,
      entry_date: outflow.entry_date,
      account_name: accounts.get(outflow.account_id),
      subcategory_name: subcategories.get(line.subcategory_id),
      item_name: items.get(line.item_id),
      voided_at: outflow.voided_at,
    };
    return [{ order, row }];
  });
  return rows.sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0)).map(({ row }) => row);
}

function sheets(backup: FullBackup): Sheet[] {
  const names = new Map(backup.profiles.map((profile) => [profile.user_id, profile.name]));
  const employeeNames = new Map(backup.employees.map((employee) => [employee.id, employee.name]));
  const salesNames = new Map(backup.subcategories.map((sub) => [sub.id, sub.name]));
  const rates = currentRates(backup);
  return [
    { name: "Pengguna", rows: backup.profiles, keys: ["user_id", "username", "name", "phone_number", "email", "role", "note", "is_active", "signs_invoices", "password_changed_at", "created_at", "created_by", "updated_at", "updated_by", "deleted_at", "deleted_by", "version"] },
    { name: "Kas", rows: backup.accounts, keys: ["id", "name", "opening_balance", "is_default", "is_active", "sort_order", "created_at", "created_by", "updated_at", "updated_by", "version"] },
    { name: "Akses Kas", rows: backup.account_access, keys: ["user_id", "account_id"] },
    { name: "Kategori", rows: backup.categories, keys: ["id", "kind", "name", "code", "report_group", "is_system", "is_active", "sort_order", "created_at", "created_by", "updated_at", "updated_by", "version"] },
    { name: "Rincian", rows: backup.subcategories, keys: ["id", "category_id", "name", "code", "is_system", "is_active", "per_employee", "sort_order", "created_at", "created_by", "updated_at", "updated_by", "version"] },
    { name: "Barang", rows: backup.items, keys: ["id", "subcategory_id", "name", "code", "is_system", "is_active", "sort_order", "created_at", "created_by", "updated_at", "updated_by", "version"] },
    { name: "Pemasukan", labels: ENTRY_LABELS, rows: backup.inflows, keys: ["id", "entry_date", "account_id", "category_id", "subcategory_id", "amount", "note", "is_in_out_total", "sort_at", "voided_at", "voided_by", "void_reason", "created_at", "created_by", "updated_at", "updated_by", "version"] },
    { name: "Pengeluaran", labels: ENTRY_LABELS, rows: backup.outflows, keys: ["id", "entry_date", "account_id", "category_id", "subcategory_id", "employee_id", "item_id", "amount", "note", "is_in_out", "sort_at", "voided_at", "voided_by", "void_reason", "created_at", "created_by", "updated_at", "updated_by", "version"] },
    { name: "Rincian barang", labels: { ...ENTRY_LABELS, id: "ID baris", amount: "Nominal" }, rows: lineRows(backup), keys: ["entry_date", "account_name", "subcategory_name", "item_name", "amount", "outflow_id", "line_no", "subcategory_id", "item_id", "voided_at", "id", "created_at", "created_by", "updated_at", "updated_by", "version"] },
    { name: "Transfer", labels: ENTRY_LABELS, rows: backup.transfers, keys: ["id", "entry_date", "source_account_id", "destination_account_id", "amount", "note", "sort_at", "voided_at", "voided_by", "void_reason", "created_at", "created_by", "updated_at", "updated_by", "version"] },
    {
      name: "Karyawan",
      rows: backup.employees.map((employee) => ({
        ...employee,
        sales_name: employee.sales_subcategory_id ? salesNames.get(employee.sales_subcategory_id) : null,
        incentive_rate: rates.get(employee.id) ?? null,
      })),
      keys: ["id", "name", "note", "profile_id", "sales_name", "incentive_rate", "sales_subcategory_id", "is_active", "created_at", "created_by", "updated_at", "updated_by", "version"],
    },
    {
      name: "Riwayat insentif",
      rows: backup.employee_incentive_rates.map((row) => ({ ...row, employee_name: employeeNames.get(row.employee_id), effective_from: row.effective_from ?? "Sejak awal" })),
      labels: { id: "ID rate" },
      keys: ["employee_name", "rate", "effective_from", "employee_id", "id", "created_at", "created_by", "updated_at", "updated_by", "version"],
    },
    { name: "Customer", rows: backup.customers, keys: ["id", "name", "address", "phone", "note", "is_active", "created_at", "created_by", "updated_at", "updated_by", "version"] },
    { name: "Invoice", rows: backup.invoices.map((invoice) => ({ ...invoice, paid_by_name: invoice.paid_by ? names.get(invoice.paid_by) : null })), keys: ["id", "number", "invoice_date", "due_date", "customer_id", "customer_name", "customer_address", "customer_phone", "company_name", "company_address", "company_phone", "signed_by", "signer_name", "discount_enabled", "discount_type", "discount_percent", "discount_input", "tax_enabled", "tax_rate", "shipping_enabled", "shipping_amount", "note", "subtotal", "discount_amount", "tax_base", "tax_amount", "grand_total", "status", "paid_on", "paid_at", "paid_by_name", "paid_by", "voided_at", "voided_by", "void_reason", "created_at", "created_by", "updated_at", "updated_by", "version"] },
    { name: "Barang Invoice", rows: backup.invoice_items, keys: ["invoice_id", "position", "description", "unit", "quantity", "unit_price", "line_total", "created_at", "created_by", "updated_at", "updated_by", "version"] },
    { name: "Profil Perusahaan", rows: backup.company_profile, keys: ["name", "address", "phone", "email", "created_at", "created_by", "updated_at", "updated_by", "version"] },
    { name: "Permintaan Perubahan", rows: backup.change_requests, keys: ["id", "entry_kind", "entry_id", "request_type", "proposed_changes", "reason", "status", "entry_version", "requested_by", "requested_at", "decided_by", "decided_at", "decision_note"] },
    { name: "Riwayat Audit", rows: backup.audit_log, keys: ["id", "table_name", "row_id", "action", "old_data", "new_data", "changed_by", "changed_at"] },
  ];
}

function cell(key: string, value: unknown): unknown {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return JSON.stringify(value);
  if (typeof value === "boolean") return value ? "Ya" : "Tidak";
  if (typeof value === "string" && (key === "status" || key === "discount_type") && VALUE_LABELS[value]) return VALUE_LABELS[value];
  if (typeof value === "string" && MOMENT_KEYS.has(key)) return momentCell(value);
  if (typeof value === "string" && DAY_KEYS.has(key) && ISO_DAY.test(value)) return dayCell(value);
  return value;
}

function column(key: string, labels: Record<string, string> = {}): Column {
  const header = labels[key] ?? LABELS[key];
  if (MONEY_KEYS.has(key)) return { header, width: 22, format: IDR_FORMAT, align: "right" };
  if (MOMENT_KEYS.has(key)) return { header, width: 18, format: DATE_TIME_FORMAT };
  if (DAY_KEYS.has(key)) return { header, width: 14, format: DATE_FORMAT };
  return { header: header ?? key, width: key.endsWith("_data") || key === "proposed_changes" ? 60 : key === "id" || key.endsWith("_id") ? 38 : 22 };
}

/** One sheet per table, voided rows and the audit trail included. */
export async function buildBackupWorkbook(backup: FullBackup): Promise<Blob> {
  const workbook = await newWorkbook();
  for (const sheet of sheets(backup)) {
    const extra = [...new Set(sheet.rows.flatMap((row) => Object.keys(row)))].filter((key) => !sheet.keys.includes(key));
    const keys = [...sheet.keys, ...extra];
    addTable(
      workbook,
      sheet.name,
      keys.map((key) => column(key, sheet.labels)),
      sheet.rows.map((row) => keys.map((key) => cell(key, row[key]))),
    );
  }
  return toBlob(workbook);
}
