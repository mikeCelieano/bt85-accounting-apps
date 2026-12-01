"use client";

import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge, Button, Checkbox, DataTable, EmptyState, PageHeader, SearchField, useToast } from "@/components/ui";
import { listCustomers, type Customer } from "@/lib/api";
import { ErrorBanner } from "@/features/manager/ui";
import { useApi } from "@/features/manager/use-api";
import { CustomerFormDialog } from "./customer-form-dialog";
import { CustomerPreview } from "./customer-preview";

type Form = { customer: Customer | null } | null;

const PHONE_QUERY = /^[\d\s+()-]+$/;
const digitsOf = (text: string) => text.replace(/\D/g, "");

function matches(customer: Customer, term: string): boolean {
  const needle = term.toLowerCase();
  if ([customer.name, customer.address, customer.phone].some((text) => text.toLowerCase().includes(needle))) return true;
  return PHONE_QUERY.test(term) && digitsOf(term) !== "" && digitsOf(customer.phone).includes(digitsOf(term));
}

export function CustomersView() {
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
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
        toolbar={
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <SearchField label="Cari" value={search} onChange={setSearch} placeholder="Nama, telepon, atau alamat" />
            <Checkbox label="Tampilkan yang diarsipkan" checked={showArchived} onChange={setShowArchived} />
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
            phone: "subAmount",
            sortValue: (customer) => customer.invoice_count,
            cell: (customer) => customer.invoice_count,
          },
        ]}
        rows={rows}
        rowKey={(customer) => customer.id}
        renderAction={(customer, layout) => (
          <div className={layout === "table" ? "flex justify-end gap-1" : "flex flex-wrap justify-end gap-1"}>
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
