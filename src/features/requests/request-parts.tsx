"use client";

import { useMemo, type ReactNode } from "react";
import { Badge, ToneTag, type BadgeTone } from "@/components/ui";
import {
  getReferenceData,
  listAccountsAdmin,
  listCategoriesAdmin,
  listEmployeesAdmin,
  ok,
  type AdminAccount,
  type AdminCategory,
  type AdminEmployee,
  type ApiResult,
  type ChangeRequestListRow,
  type ProposedChanges,
  type ReferenceData,
  type RequestStatus,
} from "@/lib/api";
import { formatDate, formatDateTime, formatIDR } from "@/lib/format";
import { KIND_LABEL, KIND_TONE } from "@/features/entries/labels";
import { useApi } from "@/features/manager/use-api";

export const STATUS_CHIP: Record<RequestStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: "Menunggu persetujuan", tone: "warning" },
  approved: { label: "Disetujui", tone: "success" },
  rejected: { label: "Ditolak", tone: "danger" },
  stale: { label: "Perlu ditinjau ulang", tone: "info" },
  cancelled: { label: "Ditarik", tone: "neutral" },
};

export type Names = {
  account: (id: string) => string;
  category: (id: string) => string;
  subcategory: (id: string) => string;
  employee: (id: string) => string;
};

const UNKNOWN = "(sudah tidak dipakai)";

/** Names for the ids inside a proposed change. Managers see every item, staff only the active ones. */
type AdminNames = { accounts: AdminAccount[]; categories: AdminCategory[]; employees: AdminEmployee[] };

async function loadAdminNames(): Promise<ApiResult<AdminNames>> {
  const [accounts, categories, employees] = await Promise.all([listAccountsAdmin(), listCategoriesAdmin(), listEmployeesAdmin()]);
  if (!accounts.ok) return accounts;
  if (!categories.ok) return categories;
  if (!employees.ok) return employees;
  return ok({ accounts: accounts.data, categories: categories.data, employees: employees.data });
}

export function useNames(manager: boolean): Names {
  const admin = useApi<AdminNames | null>(async () => (manager ? loadAdminNames() : ok(null)), `names-admin-${manager}`);
  const reference = useApi<ReferenceData | null>(async () => (manager ? ok(null) : getReferenceData()), `names-reference-${manager}`);

  return useMemo(() => {
    const accounts = new Map<string, string>();
    const categories = new Map<string, string>();
    const subcategories = new Map<string, string>();
    const employees = new Map<string, string>();
    if (manager && admin.data) {
      for (const account of admin.data.accounts) accounts.set(account.id, account.name);
      for (const employee of admin.data.employees) employees.set(employee.id, employee.name);
      for (const category of admin.data.categories) {
        categories.set(category.id, category.name);
        for (const sub of category.subcategories) subcategories.set(sub.id, sub.name);
      }
    } else if (!manager && reference.data) {
      for (const account of reference.data.accounts) accounts.set(account.id, account.name);
      for (const employee of reference.data.employees ?? []) employees.set(employee.id, employee.name);
      for (const category of reference.data.categories) {
        categories.set(category.id, category.name);
        for (const sub of category.subcategories) subcategories.set(sub.id, sub.name);
      }
    }
    return {
      account: (id) => accounts.get(id) ?? UNKNOWN,
      category: (id) => categories.get(id) ?? UNKNOWN,
      subcategory: (id) => subcategories.get(id) ?? UNKNOWN,
      employee: (id) => employees.get(id) ?? UNKNOWN,
    };
  }, [manager, admin.data, reference.data]);
}

type Field = { key: string; label: string; before: string; after: string };

const note = (value: string | null | undefined) => (value ? value : "(kosong)");

/** What the entry looks like now next to what the request would turn it into. */
function fieldsFor(request: ChangeRequestListRow, names: Names): Field[] {
  const changes: ProposedChanges = request.proposed_changes ?? {};
  const has = (key: keyof ProposedChanges) => key in changes;
  const date = (value: string | null) => (value ? formatDate(value) : "-");
  const amount = (value: number | null) => (value === null ? "-" : formatIDR(value));

  const common: Field[] = [
    {
      key: "entry_date",
      label: "Tanggal",
      before: date(request.entry_date),
      after: has("entry_date") ? date(changes.entry_date ?? null) : date(request.entry_date),
    },
  ];
  const money: Field[] = [
    {
      key: "amount",
      label: "Jumlah",
      before: amount(request.entry_amount),
      after: has("amount") ? amount(changes.amount ?? null) : amount(request.entry_amount),
    },
    {
      key: "note",
      label: "Catatan",
      before: note(request.entry_note),
      after: has("note") ? note(changes.note) : note(request.entry_note),
    },
  ];

  if (request.entry_kind === "transfer") {
    return [
      ...common,
      {
        key: "source",
        label: "Dari kas",
        before: request.entry_account_name ?? "-",
        after: has("source_account_id") ? names.account(changes.source_account_id ?? "") : (request.entry_account_name ?? "-"),
      },
      {
        key: "destination",
        label: "Ke kas",
        before: request.entry_counter_account_name ?? "-",
        after: has("destination_account_id") ? names.account(changes.destination_account_id ?? "") : (request.entry_counter_account_name ?? "-"),
      },
      ...money,
    ];
  }

  const fields: Field[] = [
    ...common,
    {
      key: "account",
      label: "Kas",
      before: request.entry_account_name ?? "-",
      after: has("account_id") ? names.account(changes.account_id ?? "") : (request.entry_account_name ?? "-"),
    },
    {
      key: "category",
      label: "Kategori",
      before: request.entry_category_name ?? "-",
      after: has("category_id") ? names.category(changes.category_id ?? "") : (request.entry_category_name ?? "-"),
    },
    {
      key: "subcategory",
      label: "Rincian",
      before: request.entry_subcategory_name ?? "-",
      after: has("subcategory_id") ? names.subcategory(changes.subcategory_id ?? "") : (request.entry_subcategory_name ?? "-"),
    },
    ...money,
  ];
  if (request.entry_kind === "outflow") {
    const yesNo = (value: boolean | null | undefined) => (value ? "Ya" : "Tidak");
    if (request.entry_employee_name || (has("employee_id") && changes.employee_id)) {
      fields.push({
        key: "employee",
        label: "Untuk karyawan",
        before: request.entry_employee_name ?? "-",
        after: has("employee_id") ? (changes.employee_id ? names.employee(changes.employee_id) : "-") : (request.entry_employee_name ?? "-"),
      });
    }
    fields.push({
      key: "in-out",
      label: "Transaksi In-Out",
      before: yesNo(request.entry_is_in_out),
      after: has("is_in_out") ? yesNo(changes.is_in_out) : yesNo(request.entry_is_in_out),
    });
  }
  return fields;
}

export function EntrySummary({ request }: { request: ChangeRequestListRow }) {
  if (request.entry_amount === null || request.entry_date === null) {
    return <p className="text-base text-ink-soft">Catatan ini tidak bisa ditampilkan lagi.</p>;
  }
  const where =
    request.entry_kind === "transfer" && request.entry_counter_account_name
      ? `${request.entry_account_name} ke ${request.entry_counter_account_name}`
      : request.entry_account_name;
  return (
    <p className="text-lg font-bold text-ink [overflow-wrap:anywhere]">
      {KIND_LABEL[request.entry_kind]}, {formatDate(request.entry_date)}
      {where ? `, ${where}` : ""}: {formatIDR(request.entry_amount)}
    </p>
  );
}

const TITLES: Record<"manager" | "staff", Record<ChangeRequestListRow["request_type"], string>> = {
  manager: { create: "Pengajuan catatan baru", edit: "Permintaan mengubah catatan", void: "Permintaan menghapus catatan" },
  staff: { create: "Pengajuan catatan baru", edit: "Minta catatan diubah", void: "Minta catatan dihapus" },
};

export const requestTitle = (request: ChangeRequestListRow, audience: "manager" | "staff") => TITLES[audience][request.request_type];

const REQUESTED: Record<ChangeRequestListRow["request_type"], string> = {
  create: "Diajukan",
  edit: "Minta diubah",
  void: "Minta dihapus",
};

export function RequestMeta({ request }: { request: ChangeRequestListRow }): ReactNode {
  return (
    <div className="flex flex-col gap-1 text-base text-ink">
      <p>
        <span className="font-bold">{REQUESTED[request.request_type]}</span> oleh {request.requested_by_name}, {formatDateTime(request.requested_at)}
      </p>
      <p className="[overflow-wrap:anywhere]">
        <span className="font-bold">Alasan:</span> {request.reason}
      </p>
    </div>
  );
}

function Facts({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-base text-ink-soft">{item.label}</dt>
          <dd className="text-base font-bold text-ink [overflow-wrap:anywhere]">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The proposed entry of a `create` request; the view fills the `entry_*` columns from the proposal. */
export function CreateDetails({ request }: { request: ChangeRequestListRow }) {
  const kind = request.entry_kind;
  const items: { label: string; value: ReactNode }[] = [
    { label: "Jenis", value: <ToneTag kind={KIND_TONE[kind]} /> },
    { label: "Tanggal", value: request.entry_date ? formatDate(request.entry_date) : "-" },
  ];
  if (kind === "transfer") {
    items.push({ label: "Dari kas", value: request.entry_account_name ?? "-" }, { label: "Ke kas", value: request.entry_counter_account_name ?? "-" });
  } else {
    items.push(
      { label: "Kas", value: request.entry_account_name ?? "-" },
      { label: "Kategori", value: request.entry_category_name ?? "-" },
      { label: "Rincian", value: request.entry_subcategory_name ?? "-" },
    );
    if (request.entry_employee_name) items.push({ label: "Untuk karyawan", value: request.entry_employee_name });
  }
  items.push({ label: "Nominal", value: <span className="tabular-nums">{request.entry_amount === null ? "-" : formatIDR(request.entry_amount)}</span> });
  items.push({ label: "Deskripsi", value: note(request.entry_note) });
  if (kind === "outflow") items.push({ label: "Transaksi In-Out", value: request.entry_is_in_out ? "Ya" : "Tidak" });
  items.push({ label: "Pengaju", value: request.requested_by_name });
  return <Facts items={items} />;
}

export function Decision({ request }: { request: ChangeRequestListRow }) {
  if (!request.decided_at) return null;
  const by = request.status === "cancelled" ? "Ditarik" : request.status === "stale" ? "Ditandai perlu ditinjau ulang" : "Diputuskan oleh " + (request.decided_by_name ?? "manager");
  return (
    <div className="flex flex-col gap-1 text-base text-ink">
      <p>
        {by}, {formatDateTime(request.decided_at)}
      </p>
      {request.decision_note && (
        <p className="[overflow-wrap:anywhere]">
          <span className="font-bold">Catatan manager:</span> {request.decision_note}
        </p>
      )}
    </div>
  );
}

/** Before and after for a pending request; for a cancellation, the entry that would be cancelled. */
export function BeforeAfter({ request, names }: { request: ChangeRequestListRow; names: Names }) {
  const fields = fieldsFor(request, names);
  const voiding = request.request_type === "void";
  return (
    <div className="flex flex-col gap-2">
      {voiding && <p className="rounded-control bg-peringatan-soft px-[12px] py-2 text-base font-bold text-peringatan">Catatan akan dihapus</p>}
      <dl className="flex flex-col">
        {fields.map((field) => {
          const changed = !voiding && field.before !== field.after;
          return (
            <div key={field.key} className="border-b border-line py-2 last:border-b-0 sm:grid sm:grid-cols-[10rem_1fr_1fr] sm:items-baseline sm:gap-x-4">
              <dt className="flex flex-wrap items-center gap-2 text-base font-bold text-ink">
                {field.label}
                {changed && <Badge tone="warning">Berubah</Badge>}
              </dt>
              <dd className="mt-1 grid gap-1 text-base text-ink sm:contents">
                <p className="[overflow-wrap:anywhere]">
                  <span className="text-ink-soft">{voiding ? "Isi: " : "Sebelum: "}</span>
                  {field.before}
                </p>
                {!voiding && (
                  <p className="[overflow-wrap:anywhere]">
                    <span className="text-ink-soft">Sesudah: </span>
                    <span className={changed ? "font-bold" : undefined}>{field.after}</span>
                  </p>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

function proposedLines(changes: ProposedChanges, names: Names): { label: string; value: string }[] {
  const lines: { label: string; value: string }[] = [];
  if (changes.entry_date !== undefined) lines.push({ label: "Tanggal", value: formatDate(changes.entry_date) });
  if (changes.account_id !== undefined) lines.push({ label: "Kas", value: names.account(changes.account_id) });
  if (changes.source_account_id !== undefined) lines.push({ label: "Dari kas", value: names.account(changes.source_account_id) });
  if (changes.destination_account_id !== undefined) lines.push({ label: "Ke kas", value: names.account(changes.destination_account_id) });
  if (changes.category_id !== undefined) lines.push({ label: "Kategori", value: names.category(changes.category_id) });
  if (changes.subcategory_id !== undefined) lines.push({ label: "Rincian", value: names.subcategory(changes.subcategory_id) });
  if (changes.employee_id !== undefined) lines.push({ label: "Untuk karyawan", value: changes.employee_id ? names.employee(changes.employee_id) : "-" });
  if (changes.amount !== undefined) lines.push({ label: "Jumlah", value: formatIDR(changes.amount) });
  if (changes.note !== undefined) lines.push({ label: "Catatan", value: note(changes.note) });
  if (changes.is_in_out !== undefined) lines.push({ label: "Transaksi In-Out", value: changes.is_in_out ? "Ya" : "Tidak" });
  return lines;
}

/** For decided requests the entry has moved on, so only the asked-for changes are listed. */
export function Requested({ request, names }: { request: ChangeRequestListRow; names: Names }) {
  if (request.request_type === "void") return <p className="text-base font-bold text-ink">Diminta: catatan dihapus</p>;
  const lines = proposedLines(request.proposed_changes ?? {}, names);
  if (lines.length === 0) return null;
  return (
    <div className="text-base text-ink">
      <p className="font-bold">Perubahan yang diminta:</p>
      <ul className="mt-1 flex flex-col gap-0.5">
        {lines.map((line) => (
          <li key={line.label} className="[overflow-wrap:anywhere]">
            {line.label} menjadi {line.value}
          </li>
        ))}
      </ul>
    </div>
  );
}
