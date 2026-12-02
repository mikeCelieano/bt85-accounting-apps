"use client";

import { FileText, Plus, SlidersHorizontal, TriangleAlert } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Button,
  ButtonLink,
  cn,
  Combobox,
  DataTable,
  EmptyState,
  MonthNavigator,
  PageHeader,
  SearchField,
  SegmentedControl,
  Select,
  useToast,
  type DataColumn,
  type SortState,
} from "@/components/ui";
import { usePhoneLayout } from "@/features/entries/viewport";
import { ErrorBanner } from "@/features/manager/ui";
import { useApi } from "@/features/manager/use-api";
import { listCustomers, type Invoice, type InvoiceListRow, type InvoiceSort, type InvoiceStatusFilter } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { formatDate, formatIDR, monthBounds, monthOf } from "@/lib/format";
import { PAYMENT_STATUS_LABEL } from "../labels";
import { useInvoiceDelivery } from "../pdf/use-invoice-delivery";
import { InvoiceActions } from "./invoice-actions";
import { MarkPaidDialog, UnmarkPaidDialog } from "./payment-dialogs";
import { PaymentBadge } from "./payment-badge";
import { useInvoicePages, type InvoiceFilter } from "./use-invoice-pages";
import { useOverdueInvoices } from "./use-overdue-invoices";
import { VoidInvoiceDialog } from "./void-invoice-dialog";

type Scope = "month" | "all";
type StatusChoice = "all" | InvoiceStatusFilter;

const STATUS_OPTIONS: { value: StatusChoice; label: string }[] = [
  { value: "all", label: "Semua status" },
  { value: "unpaid", label: PAYMENT_STATUS_LABEL.unpaid },
  { value: "overdue", label: PAYMENT_STATUS_LABEL.overdue },
  { value: "paid", label: PAYMENT_STATUS_LABEL.paid },
  { value: "void", label: PAYMENT_STATUS_LABEL.void },
];

// Tighter cell padding keeps the list inside a 1280px window with the sidebar open.
const TIGHT = "px-1.5!";

const SORT_OPTIONS: { value: InvoiceSort; label: string }[] = [
  { value: "date_desc", label: "Tanggal: terbaru dulu" },
  { value: "date_asc", label: "Tanggal: terlama dulu" },
  { value: "total_desc", label: "Total: terbesar dulu" },
  { value: "total_asc", label: "Total: terkecil dulu" },
  { value: "status", label: "Status" },
];

const HEADER_SORT: Record<InvoiceSort, SortState> = {
  date_desc: { id: "date", dir: "desc" },
  date_asc: { id: "date", dir: "asc" },
  total_desc: { id: "total", dir: "desc" },
  total_asc: { id: "total", dir: "asc" },
  status: { id: "status", dir: "asc" },
};

function sortFromHeader(state: SortState | null): InvoiceSort {
  if (!state) return "date_desc";
  if (state.id === "status") return "status";
  return `${state.id === "total" ? "total" : "date"}_${state.dir}`;
}

const SEARCH_DELAY_MS = 350;
const ALL_CUSTOMERS = "";

function toRow(invoice: Invoice): InvoiceListRow {
  return {
    id: invoice.id,
    number: invoice.number,
    invoice_date: invoice.invoice_date,
    due_date: invoice.due_date,
    customer_id: invoice.customer_id,
    customer_name: invoice.customer_name,
    grand_total: invoice.grand_total,
    status: invoice.status,
    payment_status: invoice.payment_status,
    paid_on: invoice.paid_on,
    version: invoice.version,
    created_at: invoice.created_at,
    voided_at: invoice.voided_at,
  };
}

function StatusCell({ row }: { row: InvoiceListRow }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <div className="whitespace-nowrap">
        <PaymentBadge status={row.payment_status} />
      </div>
      {row.paid_on && <span className="tabular-nums text-ink-soft">Dibayar {formatDate(row.paid_on)}</span>}
    </div>
  );
}

export function InvoiceList() {
  const me = useMe();
  const delivery = useInvoiceDelivery();
  const phone = usePhoneLayout();
  const overdue = useOverdueInvoices();
  const toast = useToast();
  const panelId = useId();
  const scopeBeforeOverdue = useRef<Scope | null>(null);
  const customers = useApi(() => listCustomers(true), "invoice-filter-customers");

  const [scope, setScope] = useState<Scope>("month");
  const [month, setMonth] = useState(() => monthOf(me.today));
  const [customerId, setCustomerId] = useState(ALL_CUSTOMERS);
  const [status, setStatus] = useState<StatusChoice>("all");
  const [sort, setSort] = useState<InvoiceSort>("date_desc");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [voiding, setVoiding] = useState<InvoiceListRow | null>(null);
  const [marking, setMarking] = useState<InvoiceListRow | null>(null);
  const [unmarking, setUnmarking] = useState<InvoiceListRow | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setTerm(search.trim()), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [search]);

  const filter = useMemo<InvoiceFilter>(() => {
    const bounds = scope === "month" ? monthBounds(month) : null;
    return {
      from: bounds?.from,
      to: bounds?.to,
      customerId: customerId || undefined,
      status: status === "all" ? undefined : status,
      sort,
      search: term || undefined,
    };
  }, [scope, month, customerId, status, sort, term]);

  const pages = useInvoicePages(filter);
  const filtered = scope === "month" || customerId !== ALL_CUSTOMERS || status !== "all" || term !== "";
  const overdueCount = overdue.rows?.length ?? 0;
  const activeCount = [scope !== "month", customerId !== ALL_CUSTOMERS, status !== "all", sort !== "date_desc"].filter(Boolean).length;
  const monthNavigator = scope === "month" && <MonthNavigator compact={phone} value={month} onChange={setMonth} />;

  const customerOptions = useMemo(
    () => [
      { value: ALL_CUSTOMERS, label: "Semua customer" },
      ...(customers.data ?? []).map((customer) => ({ value: customer.id, label: customer.is_active ? customer.name : `${customer.name} (diarsipkan)` })),
    ],
    [customers.data],
  );

  const columns: DataColumn<InvoiceListRow>[] = [
    { id: "number", header: "No. Invoice", phone: "primary", className: TIGHT, cell: (row) => <span className="font-bold [overflow-wrap:anywhere] md:whitespace-nowrap">{row.number}</span> },
    { id: "date", header: "Tanggal", phone: "subAmount", className: TIGHT, sortValue: (row) => row.invoice_date, cell: (row) => formatDate(row.invoice_date) },
    { id: "due", header: "Jatuh tempo", phone: "subAmount", className: TIGHT, cell: (row) => formatDate(row.due_date) },
    { id: "customer", header: "Customer", phone: "secondary", className: TIGHT, cell: (row) => <span className="[overflow-wrap:anywhere]">{row.customer_name}</span> },
    { id: "total", header: "Grand total", numeric: true, phone: "amount", className: TIGHT, sortValue: (row) => row.grand_total, cell: (row) => formatIDR(row.grand_total) },
    { id: "status", header: "Status", phone: "tag", className: TIGHT, sortValue: (row) => row.payment_status, cell: (row) => <StatusCell row={row} /> },
  ];

  const renderAction = (row: InvoiceListRow, layout: "table" | "stack") => (
    <InvoiceActions row={row} layout={layout} delivery={delivery} onMarkPaid={setMarking} onUnmarkPaid={setUnmarking} onVoid={setVoiding} />
  );

  function changeStatus(next: StatusChoice) {
    setStatus(next);
    if (next === "overdue" || next === "unpaid") setScope("all");
  }

  // The chip counts every overdue invoice, so applying it also clears what would hide some of them.
  function toggleOverdue() {
    if (status === "overdue") {
      setStatus("all");
      if (scopeBeforeOverdue.current) setScope(scopeBeforeOverdue.current);
      scopeBeforeOverdue.current = null;
      return;
    }
    scopeBeforeOverdue.current = scope;
    setStatus("overdue");
    setScope("all");
    setCustomerId(ALL_CUSTOMERS);
    setSearch("");
    setTerm("");
  }

  // Under a status filter a changed invoice may no longer belong in the list, so it drops out instead of staying with a new status.
  function applyRow(invoice: Invoice) {
    const row = toRow(invoice);
    const wanted = filter.status;
    const stays = !wanted || row.payment_status === wanted || (wanted === "unpaid" && row.payment_status === "overdue");
    if (stays) pages.replaceRow(row);
    else pages.removeRow(row.id);
    overdue.reload();
  }

  function reloadBoth() {
    pages.reload();
    overdue.reload();
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Daftar Invoice"
        description="Semua invoice yang pernah dibuat. Pilih status atau urutan untuk menemukannya lebih cepat."
        actions={
          <ButtonLink href="/invoice/baru/" size="lg" icon={Plus}>
            Buat Invoice
          </ButtonLink>
        }
      />

      {delivery.status}

      {overdue.error && <ErrorBanner error={overdue.error} onRetry={overdue.reload} />}

      <div className="flex flex-col gap-3">
        <SearchField label="Cari invoice" placeholder="No. invoice atau nama customer" value={search} onChange={setSearch} className="md:max-w-xl [&>input]:md:w-auto [&>input]:md:flex-1" />
        {phone && monthNavigator}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={SlidersHorizontal}
            aria-expanded={panelOpen}
            aria-controls={panelId}
            onClick={() => setPanelOpen((open) => !open)}
            className="md:hidden"
          >
            {activeCount > 0 ? `Saring (${activeCount} aktif)` : "Saring"}
          </Button>
          {(overdueCount > 0 || status === "overdue") && (
            <Button variant={status === "overdue" ? "primary" : "secondary"} size="sm" icon={TriangleAlert} aria-pressed={status === "overdue"} onClick={toggleOverdue}>
              {`Overdue (${overdueCount})`}
            </Button>
          )}
        </div>
        {scope === "all" && (status === "overdue" || status === "unpaid") && (
          <p role="status" className="text-base text-ink-soft">
            Menampilkan semua bulan.
          </p>
        )}
        <div id={panelId} className={cn("flex-col gap-3 rounded-card border border-line bg-surface p-3 md:flex md:p-[16px]", panelOpen ? "flex" : "hidden")}>
          <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
            <SegmentedControl
              legend="Periode"
              showLegend
              value={scope}
              onChange={setScope}
              options={[
                { value: "month", label: "Per bulan" },
                { value: "all", label: "Semua" },
              ]}
            />
            {!phone && monthNavigator}
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <Combobox
              label="Customer"
              options={customerOptions}
              value={customerId}
              onChange={setCustomerId}
              placeholder="Semua customer"
              emptyText="Customer tidak ditemukan"
            />
            <Select label="Status" value={status} onChange={(event) => changeStatus(event.currentTarget.value as StatusChoice)}>
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            <div className="max-md:col-span-2">
              <Select label="Urutkan" value={sort} onChange={(event) => setSort(event.currentTarget.value as InvoiceSort)}>
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </div>
      </div>

      <section aria-label="Daftar invoice" className="flex flex-col gap-4">
        {pages.error ? (
          <ErrorBanner error={pages.error} onRetry={pages.reload} />
        ) : (
          <>
            <DataTable
              caption="Daftar invoice"
              className="max-md:[&>div:has(>label)]:hidden"
              columns={columns}
              sort={HEADER_SORT[sort]}
              onSortChange={(next) => setSort(sortFromHeader(next))}
              rows={pages.rows}
              rowKey={(row) => row.id}
              loading={pages.loading}
              actionHeader="Aksi"
              renderAction={renderAction}
              noun="invoice"
              empty={
                <EmptyState
                  icon={FileText}
                  title="Belum ada invoice."
                  description={filtered ? "Tidak ada invoice yang cocok dengan pilihan di atas. Coba ubah bulan atau filternya." : undefined}
                  action={
                    <ButtonLink href="/invoice/baru/" size="lg" icon={Plus}>
                      Buat Invoice
                    </ButtonLink>
                  }
                />
              }
            />
            {pages.moreError && <ErrorBanner error={pages.moreError} onRetry={() => void pages.loadMore()} />}
            {pages.hasMore && (
              <Button variant="secondary" size="lg" fullWidth loading={pages.loadingMore} loadingLabel="Memuat…" onClick={() => void pages.loadMore()}>
                Muat lebih banyak
              </Button>
            )}
          </>
        )}
      </section>

      <VoidInvoiceDialog
        key={voiding?.id ?? "closed"}
        invoice={voiding}
        onClose={() => setVoiding(null)}
        onConflict={reloadBoth}
        onVoided={(invoice) => {
          applyRow(invoice);
          setVoiding(null);
          toast.success(`Invoice ${invoice.number} dibatalkan.`);
        }}
      />
      <MarkPaidDialog
        key={marking ? `lunas-${marking.id}` : "lunas-closed"}
        invoice={marking}
        today={me.today}
        onClose={() => setMarking(null)}
        onConflict={reloadBoth}
        onDone={(invoice) => {
          applyRow(invoice);
          setMarking(null);
          toast.success(`${invoice.number} ditandai lunas.`);
        }}
      />
      <UnmarkPaidDialog
        key={unmarking ? `batal-lunas-${unmarking.id}` : "batal-lunas-closed"}
        invoice={unmarking}
        onClose={() => setUnmarking(null)}
        onConflict={reloadBoth}
        onDone={(invoice) => {
          applyRow(invoice);
          setUnmarking(null);
          toast.success(`${invoice.number} kembali jadi ${PAYMENT_STATUS_LABEL[invoice.payment_status]}.`);
        }}
      />
    </div>
  );
}
