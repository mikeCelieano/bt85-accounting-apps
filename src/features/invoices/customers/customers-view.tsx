"use client";

import { Check, Plus } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { Badge, Button, DataTable, EmptyState, PageHeader, SearchField, Select, useToast, type SortState } from "@/components/ui";
import { listCustomers, type Customer } from "@/lib/api";
import { ErrorBanner } from "@/features/manager/ui";
import { useApi } from "@/features/manager/use-api";
import { CustomerFormDialog } from "./customer-form-dialog";
import { CustomerPreview } from "./customer-preview";

type Form = { customer: Customer | null } | null;

const PHONE_QUERY = /^[\d\s+()-]+$/;
const digitsOf = (text: string) => text.replace(/\D/g, "");

const SORT_CHOICES = [
  { value: "name:asc", label: "Nama: A ke Z" },
  { value: "name:desc", label: "Nama: Z ke A" },
  { value: "invoices:asc", label: "Invoice: Terkecil dulu" },
  { value: "invoices:desc", label: "Invoice: Terbesar dulu" },
];

function ArchivedToggle({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  const id = useId();
  return (
    <label htmlFor={id} className="group/check relative flex min-h-target cursor-pointer items-center gap-2.5 text-base font-bold text-ink has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
      <input id={id} type="checkbox" checked={checked} onChange={(event) => onChange(event.currentTarget.checked)} className="sr-only" />
      <span
        aria-hidden
        className="flex size-5 shrink-0 items-center justify-center rounded-box border-2 border-edge bg-surface text-white group-has-checked/check:border-primary group-has-checked/check:bg-primary"
      >
        <Check className="size-3.5 opacity-0 group-has-checked/check:opacity-100" strokeWidth={3.5} />
      </span>
      Tampilkan yang diarsipkan
    </label>
  );
}

function matches(customer: Customer, term: string): boolean {
  const needle = term.toLowerCase();
  if ([customer.name, customer.address, customer.phone].some((text) => text.toLowerCase().includes(needle))) return true;
  return PHONE_QUERY.test(term) && digitsOf(term) !== "" && digitsOf(customer.phone).includes(digitsOf(term));
}

export function CustomersView() {
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [sort, setSort] = useState<SortState | null>(null);
  const [form, setForm] = useState<Form>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const toast = useToast();
  const list = useApi(() => listCustomers(showArchived), showArchived ? "customers:all" : "customers:active");

  const term = search.trim();
  const rows = useMemo(() => (list.data ?? []).filter((customer) => term === "" || matches(customer, term)), [list.data, term]);
  const nothingYet = list.data !== undefined && list.data.length === 0 && term === "";

  const add = (
    <Button icon={Plus} onClick={() => setForm({ customer: null })}>
      Tambah Customer
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Daftar Customer" actions={add} />
      {list.state.status === "error" && <ErrorBanner error={list.state.error} onRetry={list.reload} />}

      <DataTable<Customer>
        caption="Daftar customer"
        noun="customer"
        loading={list.data === undefined && list.state.status === "loading"}
        pageSizeOptions={[25, 50, 100, "all"]}
        sort={sort}
        onSortChange={setSort}
        hidePhoneSort
        toolbar={
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <SearchField label="Cari" value={search} onChange={setSearch} placeholder="Nama, telepon, atau alamat" className="max-sm:w-full" />
            <div className="flex items-center gap-2 max-sm:w-full md:hidden">
              <span aria-hidden className="shrink-0 text-base font-bold text-ink">
                Urutkan
              </span>
              <div className="min-w-0 flex-1 sm:w-64 sm:flex-none [&_label]:sr-only">
                <Select
                  label="Urutkan"
                  placeholder="Pilih urutan"
                  value={sort ? `${sort.id}:${sort.dir}` : ""}
                  onChange={(event) => {
                    const [id, dir] = event.currentTarget.value.split(":");
                    setSort({ id, dir: dir as SortState["dir"] });
                  }}
                >
                  {SORT_CHOICES.map((choice) => (
                    <option key={choice.value} value={choice.value}>
                      {choice.label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <ArchivedToggle checked={showArchived} onChange={setShowArchived} />
          </div>
        }
        columns={[
          {
            id: "name",
            header: "Nama",
            phone: "primary",
            sortValue: (customer) => customer.name,
            cell: (customer) => (
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{customer.name}</span>
                {!customer.is_active && <Badge>Diarsipkan</Badge>}
              </span>
            ),
          },
          {
            id: "address",
            header: "Alamat",
            phone: "secondary",
            className: "min-w-48 max-w-80 [overflow-wrap:anywhere]",
            cell: (customer) => customer.address,
          },
          {
            id: "phone",
            header: "Telepon",
            phone: "secondary",
            className: "whitespace-nowrap",
            cell: (customer) => customer.phone,
          },
          {
            id: "note",
            header: "Catatan",
            className: "min-w-40 max-w-64 [overflow-wrap:anywhere]",
            cell: (customer) => customer.note ?? "-",
          },
          {
            id: "invoices",
            header: "Invoice",
            numeric: true,
            phone: "secondary",
            sortValue: (customer) => customer.invoice_count,
            cell: (customer) => (
              <>
                <span className="md:hidden">{customer.invoice_count} invoice</span>
                <span className="max-md:hidden">{customer.invoice_count}</span>
              </>
            ),
          },
        ]}
        rows={rows}
        rowKey={(customer) => customer.id}
        renderAction={(customer, layout) => (
          <div className={layout === "table" ? "flex justify-end gap-2" : "flex flex-wrap justify-end gap-2!"}>
            <Button variant="ghost" aria-label={`Lihat ${customer.name}`} onClick={() => setPreviewId(customer.id)}>
              Lihat
            </Button>
            <Button variant="ghost" aria-label={`Ubah ${customer.name}`} onClick={() => setForm({ customer })}>
              Ubah
            </Button>
          </div>
        )}
        empty={
          nothingYet ? (
            <EmptyState title="Belum ada customer." description="Customer yang Anda tambahkan muncul di sini dan bisa dipilih saat membuat invoice." action={add} />
          ) : (
            <EmptyState title="Tidak ditemukan" description={`Tidak ada customer yang cocok dengan "${term}".`} />
          )
        }
      />

      <CustomerFormDialog
        open={form !== null}
        customer={form?.customer}
        onClose={() => setForm(null)}
        onSaved={(saved) => {
          const wasNew = form?.customer == null;
          setForm(null);
          toast.success(wasNew ? `${saved.name} ditambahkan.` : `${saved.name} diperbarui.`);
          list.reload();
        }}
      />

      {previewId && (
        <CustomerPreview
          key={previewId}
          customerId={previewId}
          onClose={() => setPreviewId(null)}
          onChanged={list.reload}
          onDeleted={(name) => {
            setPreviewId(null);
            toast.success(`${name} dihapus.`);
            list.reload();
          }}
        />
      )}
    </div>
  );
}
