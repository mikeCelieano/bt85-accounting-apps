"use client";

import { ArrowRight } from "lucide-react";
import { useId, useMemo, type ReactNode } from "react";
import { Badge, cn, ToneTag, type BadgeTone } from "@/components/ui";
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
import { Fact, FactList } from "@/features/entries/facts";
import { KIND_LABEL, KIND_TONE } from "@/features/entries/labels";
import { partsFromEntry, type LinePart } from "@/features/entries/line-model";
import { LinesTable } from "@/features/entries/lines-table";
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
  item: (id: string) => string;
  /** Whether the rincian belongs to Pembelian, the only category whose entries carry a nama barang. */
  purchase: (subcategoryId: string) => boolean;
};

const UNKNOWN = "(sudah tidak dipakai)";
const DEFAULT_ITEM = "Lainnya";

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
    const items = new Map<string, string>();
    const purchase = new Set<string>();
    if (manager && admin.data) {
      for (const account of admin.data.accounts) accounts.set(account.id, account.name);
      for (const employee of admin.data.employees) employees.set(employee.id, employee.name);
      for (const category of admin.data.categories) {
        categories.set(category.id, category.name);
        for (const sub of category.subcategories) {
          subcategories.set(sub.id, sub.name);
          if (category.code === "PURCHASE") purchase.add(sub.id);
          for (const item of sub.items) items.set(item.id, item.name);
        }
      }
    } else if (!manager && reference.data) {
      for (const account of reference.data.accounts) accounts.set(account.id, account.name);
      for (const employee of reference.data.employees ?? []) employees.set(employee.id, employee.name);
      for (const category of reference.data.categories) {
        categories.set(category.id, category.name);
        for (const sub of category.subcategories) {
          subcategories.set(sub.id, sub.name);
          if (category.code === "PURCHASE") purchase.add(sub.id);
          for (const item of sub.items ?? []) items.set(item.id, item.name);
        }
      }
    }
    return {
      account: (id) => accounts.get(id) ?? UNKNOWN,
      category: (id) => categories.get(id) ?? UNKNOWN,
      subcategory: (id) => subcategories.get(id) ?? UNKNOWN,
      employee: (id) => employees.get(id) ?? UNKNOWN,
      item: (id) => items.get(id) ?? UNKNOWN,
      purchase: (subcategoryId) => purchase.has(subcategoryId),
    };
  }, [manager, admin.data, reference.data]);
}

type Field = { key: string; label: string; before: string; after: string };

const sumOf = (parts: LinePart[]) => parts.reduce((sum, part) => sum + part.amount, 0);

const sameParts = (a: LinePart[], b: LinePart[]) =>
  a.length === b.length && a.every((part, index) => part.subcategoryId === b[index].subcategoryId && part.item === b[index].item && part.amount === b[index].amount);

type ListChange = { before: LinePart[]; after: LinePart[]; asked: boolean; changed: boolean };

/** A request without `lines` keeps the list; `lines` null or empty turns it back into one item. */
function listChange(request: ChangeRequestListRow): ListChange | null {
  const before = partsFromEntry(request.entry_lines ?? []);
  const asked = request.proposed_changes !== null && "lines" in request.proposed_changes;
  const after = asked ? partsFromEntry(request.proposed_lines ?? []) : before;
  if (before.length === 0 && after.length === 0) return null;
  return { before, after, asked, changed: asked && !sameParts(before, after) };
}

const NO_LIST = "Satu barang (tanpa daftar)";

function ListSide({ title, parts, as = "h4" }: { title: string; parts: LinePart[]; as?: "h3" | "h4" }) {
  const Heading = as;
  return parts.length > 0 ? (
    <LinesTable as={as} size="lg" title={title} parts={parts} total={sumOf(parts)} />
  ) : (
    <div className="flex flex-col gap-1">
      <Heading className={as === "h3" ? "text-lg font-bold text-ink" : "text-base font-bold text-ink"}>{title}</Heading>
      <p className="text-base text-ink">{NO_LIST}</p>
    </div>
  );
}

function ListBlock({ list, both }: { list: ListChange; both: boolean }) {
  if (!both) return <ListSide as="h3" title="Daftar barang yang diminta" parts={list.after} />;
  if (!list.changed) return <LinesTable size="lg" parts={list.before} title="Daftar barang" total={sumOf(list.before)} />;
  return (
    <section aria-label="Daftar barang berubah" className="-mx-3 flex flex-col gap-3 rounded-control bg-peringatan-soft px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-lg font-bold text-ink">Daftar barang</h3>
        <Badge tone="warning">Berubah</Badge>
      </div>
      <ListSide title="Sebelum" parts={list.before} />
      <ListSide title="Sesudah" parts={list.after} />
    </section>
  );
}

const note = (value: string | null | undefined) => (value ? value : "(kosong)");

/** What the entry looks like now next to what the request would turn it into. */
function fieldsFor(request: ChangeRequestListRow, names: Names): Field[] {
  const changes: ProposedChanges = request.proposed_changes ?? {};
  const has = (key: keyof ProposedChanges) => key in changes;
  const date = (value: string | null) => (value ? formatDate(value) : "-");
  const amount = (value: number | null) => (value === null ? "-" : formatIDR(value));

  const mirrored = (listChange(request)?.after.length ?? 0) > 0;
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
    ...(mirrored
      ? []
      : [
          {
            key: "subcategory",
            label: "Rincian",
            before: request.entry_subcategory_name ?? "-",
            after: has("subcategory_id") ? names.subcategory(changes.subcategory_id ?? "") : (request.entry_subcategory_name ?? "-"),
          },
        ]),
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
    const moved = has("subcategory_id") && changes.subcategory_id !== request.entry_subcategory_id;
    const toPurchase = moved && names.purchase(changes.subcategory_id ?? "");
    if (!mirrored && (request.entry_item_name || (has("item_id") && changes.item_id) || toPurchase)) {
      const kept = request.entry_item_name ?? "-";
      fields.push({
        key: "item",
        label: "Nama barang",
        before: kept,
        after: has("item_id") ? (changes.item_id ? names.item(changes.item_id) : DEFAULT_ITEM) : moved ? (toPurchase ? DEFAULT_ITEM : "-") : kept,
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

/** The card around one request: the status badge sits beside the title when it fits and drops under it when it does not. */
export function RequestCard({ request, audience, children }: { request: ChangeRequestListRow; audience: "manager" | "staff"; children: ReactNode }) {
  const headingId = useId();
  const chip = STATUS_CHIP[request.status];
  return (
    <section aria-labelledby={headingId} className="rounded-card border border-line bg-surface p-[16px]">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <h2 id={headingId} className="min-w-0 text-lg font-bold text-ink [text-wrap:balance]">
          {requestTitle(request, audience)}
        </h2>
        <Badge tone={chip.tone}>{chip.label}</Badge>
      </div>
      {children}
    </section>
  );
}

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

/** The proposed entry of a `create` request; the view fills the `entry_*` columns from the proposal. */
export function CreateDetails({ request }: { request: ChangeRequestListRow }) {
  const kind = request.entry_kind;
  const parts = partsFromEntry(request.entry_lines ?? []);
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
    );
    if (parts.length === 0) {
      items.push({ label: "Rincian", value: request.entry_subcategory_name ?? "-" });
      if (request.entry_item_name) items.push({ label: "Nama barang", value: request.entry_item_name });
    }
    if (request.entry_employee_name) items.push({ label: "Untuk karyawan", value: request.entry_employee_name });
  }
  items.push({ label: "Nominal", value: <span className="tabular-nums">{request.entry_amount === null ? "-" : formatIDR(request.entry_amount)}</span> });
  items.push({ label: "Deskripsi", value: note(request.entry_note) });
  if (kind === "outflow") items.push({ label: "Transaksi In-Out", value: request.entry_is_in_out ? "Ya" : "Tidak" });
  items.push({ label: "Pengaju", value: request.requested_by_name });
  return (
    <div className="flex flex-col gap-3">
      <FactList>
        {items.map((item) => (
          <Fact key={item.label} label={item.label}>
            {item.value}
          </Fact>
        ))}
      </FactList>
      {parts.length > 0 && <LinesTable size="lg" parts={parts} title="Rincian barang" total={request.entry_amount ?? sumOf(parts)} />}
    </div>
  );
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

/** Before and after for a pending request, changed fields first; for a cancellation, the entry that would be cancelled. */
export function BeforeAfter({ request, names }: { request: ChangeRequestListRow; names: Names }) {
  const fields = fieldsFor(request, names);
  const voiding = request.request_type === "void";
  const isChanged = (field: Field) => !voiding && field.before !== field.after;
  const ordered = voiding ? fields : [...fields.filter(isChanged), ...fields.filter((field) => !isChanged(field))];
  const list = listChange(request);
  return (
    <div className="flex flex-col gap-2">
      {voiding && <p className="rounded-control bg-peringatan-soft px-[12px] py-2 text-base font-bold text-peringatan">Catatan akan dihapus</p>}
      <dl className="flex flex-col">
        {ordered.map((field) => {
          const changed = isChanged(field);
          return (
            <div
              key={field.key}
              className={cn(
                "grid grid-cols-[7rem_1fr] gap-x-3 py-2 sm:grid-cols-[10rem_1fr_1fr] sm:items-baseline sm:gap-x-4",
                changed ? "-mx-3 my-0.5 rounded-control bg-peringatan-soft px-3" : "border-b border-line last:border-b-0",
              )}
            >
              <dt className={cn("flex flex-wrap items-center gap-2 text-base", changed ? "col-span-2 font-bold text-ink sm:col-span-1" : "text-ink-soft sm:font-bold sm:text-ink")}>
                {field.label}
                {changed && <Badge tone="warning">Berubah</Badge>}
              </dt>
              <dd className={cn("text-base text-ink sm:contents", changed && "col-span-2 mt-1")}>
                {voiding ? (
                  <p className="[overflow-wrap:anywhere]">
                    <span className="text-ink-soft">Isi: </span>
                    {field.before}
                  </p>
                ) : (
                  <>
                    <p className={cn("flex flex-wrap items-center gap-x-2 gap-y-0.5 sm:hidden", !changed && "font-bold")}>
                      {changed ? (
                        <>
                          <span className="sr-only">Sebelum: </span>
                          <span className="text-ink-soft [overflow-wrap:anywhere]">{field.before}</span>
                          <ArrowRight aria-hidden className="size-4 shrink-0" />
                          <span className="sr-only">Sesudah: </span>
                          <span className="font-bold [overflow-wrap:anywhere]">{field.after}</span>
                        </>
                      ) : (
                        <span className="[overflow-wrap:anywhere]">{field.before}</span>
                      )}
                    </p>
                    <p className="[overflow-wrap:anywhere] max-sm:hidden">
                      <span className="text-ink-soft">Sebelum: </span>
                      {field.before}
                    </p>
                    <p className="[overflow-wrap:anywhere] max-sm:hidden">
                      <span className="text-ink-soft">Sesudah: </span>
                      <span className={changed ? "font-bold" : undefined}>{field.after}</span>
                    </p>
                  </>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      {list && <ListBlock list={list} both />}
    </div>
  );
}

function proposedLines(changes: ProposedChanges, names: Names): { label: string; value: string }[] {
  const lines: { label: string; value: string }[] = [];
  const listAsked = Array.isArray(changes.lines) && changes.lines.length > 0;
  if (changes.entry_date !== undefined) lines.push({ label: "Tanggal", value: formatDate(changes.entry_date) });
  if (changes.account_id !== undefined) lines.push({ label: "Kas", value: names.account(changes.account_id) });
  if (changes.source_account_id !== undefined) lines.push({ label: "Dari kas", value: names.account(changes.source_account_id) });
  if (changes.destination_account_id !== undefined) lines.push({ label: "Ke kas", value: names.account(changes.destination_account_id) });
  if (changes.category_id !== undefined) lines.push({ label: "Kategori", value: names.category(changes.category_id) });
  if (changes.subcategory_id !== undefined && !listAsked) lines.push({ label: "Rincian", value: names.subcategory(changes.subcategory_id) });
  if (changes.item_id !== undefined && !listAsked) lines.push({ label: "Nama barang", value: changes.item_id ? names.item(changes.item_id) : DEFAULT_ITEM });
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
  const list = listChange(request);
  const listAsked = list !== null && list.asked;
  if (lines.length === 0 && !listAsked) return null;
  return (
    <div className="flex flex-col gap-3">
      {lines.length > 0 && (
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
      )}
      {list && listAsked && <ListBlock list={list} both={request.status === "pending"} />}
    </div>
  );
}
