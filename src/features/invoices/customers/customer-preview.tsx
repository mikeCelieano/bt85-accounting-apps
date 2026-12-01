"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, type ReactNode } from "react";
import { Badge, Banner, Button, ConfirmDialog, Dialog, SkeletonList } from "@/components/ui";
import { closeLayersThen } from "@/components/ui/modal-history";
import {
  deleteCustomer,
  getCustomer,
  messageFor,
  setCustomerActive,
  type ApiResult,
  type CustomerDetail,
  type CustomerInvoiceSummary,
} from "@/lib/api";
import { formatDate, formatIDR } from "@/lib/format";
import { ErrorBanner } from "@/features/manager/ui";
import { useApi } from "@/features/manager/use-api";
import { PaymentBadge } from "../list/payment-badge";
import { CustomerFormDialog } from "./customer-form-dialog";

const IN_USE_MESSAGE = "Customer ini sudah dipakai di invoice, jadi tidak bisa dihapus. Arsipkan saja.";

type Confirm = "archive" | "delete" | null;
type Result = { tone: "success" | "danger"; text: string } | null;

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-base font-bold text-ink">{label}</dt>
      <dd className="whitespace-pre-line text-base text-ink [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function InvoiceRow({ invoice }: { invoice: CustomerInvoiceSummary }) {
  const router = useRouter();
  const href = `/invoice/ubah/?id=${encodeURIComponent(invoice.id)}`;
  return (
    <li>
      <Link
        href={href}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
          event.preventDefault();
          closeLayersThen(({ replace }) => (replace ? router.replace(href) : router.push(href)));
        }}
        className="flex min-h-target flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 hover:bg-sunken"
      >
        <span className="min-w-0 font-bold text-primary [overflow-wrap:anywhere]">{invoice.number}</span>
        <span className="text-ink-soft">{formatDate(invoice.invoice_date)}</span>
        <span className="ml-auto font-bold tabular-nums">{formatIDR(invoice.grand_total)}</span>
        <PaymentBadge status={invoice.payment_status} />
      </Link>
    </li>
  );
}

export function CustomerPreview({
  customerId,
  onClose,
  onChanged,
  onDeleted,
}: {
  customerId: string;
  onClose: () => void;
  onChanged: () => void;
  onDeleted: (name: string) => void;
}) {
  const detail = useApi(() => getCustomer(customerId), `customer:${customerId}`);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const customer: CustomerDetail | null = detail.data ?? null;
  const loaded = detail.data !== undefined;
  const invoicesId = useId();

  async function run(action: () => Promise<ApiResult<unknown>>, success: string, afterSuccess?: () => void) {
    setBusy(true);
    const outcome = await action();
    setBusy(false);
    setConfirm(null);
    if (outcome.ok) {
      setResult({ tone: "success", text: success });
      afterSuccess?.();
      return;
    }
    setResult({ tone: "danger", text: outcome.error.key === "in_use" ? IN_USE_MESSAGE : messageFor(outcome.error.key) });
    detail.reload();
  }

  const setActive = (active: boolean) =>
    customer &&
    run(() => setCustomerActive(customer.id, active), active ? "Customer aktif lagi." : "Customer diarsipkan.", () => {
      detail.reload();
      onChanged();
    });

  const remove = () =>
    customer &&
    run(
      () => deleteCustomer(customer.id),
      "Customer dihapus.",
      () => onDeleted(customer.name),
    );

  const footer = customer && (
    <>
      {customer.invoice_count === 0 && (
        <Button variant="secondary" onClick={() => setConfirm("delete")}>
          Hapus
        </Button>
      )}
      {customer.is_active ? (
        <Button variant="secondary" onClick={() => setConfirm("archive")}>
          Arsipkan
        </Button>
      ) : (
        <Button variant="secondary" loading={busy} loadingLabel="Mengaktifkan…" onClick={() => setActive(true)}>
          Aktifkan
        </Button>
      )}
      <Button onClick={() => setEditing(true)}>Ubah</Button>
    </>
  );

  return (
    <>
      <Dialog open title={customer?.name ?? "Customer"} onClose={onClose} footer={footer}>
        <div className="flex flex-col gap-4">
          {result && <Banner tone={result.tone}>{result.text}</Banner>}
          {detail.state.status === "error" && !customer && <ErrorBanner error={detail.state.error} onRetry={detail.reload} />}
          {!loaded && detail.state.status === "loading" && <SkeletonList rows={4} />}
          {loaded && !customer && <Banner tone="warning">Customer ini tidak ditemukan. Mungkin sudah dihapus.</Banner>}
          {customer && (
            <>
              <dl className="flex flex-col gap-3">
                {!customer.is_active && (
                  <div>
                    <Badge>Diarsipkan</Badge>
                  </div>
                )}
                <Detail label="Nama customer">{customer.name}</Detail>
                <Detail label="Alamat">{customer.address}</Detail>
                <Detail label="Nomor telepon">{customer.phone}</Detail>
                <Detail label="Catatan">{customer.note ?? "-"}</Detail>
              </dl>
              <section aria-labelledby={invoicesId} className="flex flex-col gap-2">
                <p className="text-base font-bold text-ink">Jumlah invoice: {customer.invoice_count}</p>
                <h3 id={invoicesId} className="text-lg font-bold text-ink">
                  5 invoice terbaru
                </h3>
                {customer.recent_invoices.length === 0 ? (
                  <p className="text-base text-ink-soft">Belum ada invoice untuk customer ini.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-card border border-line">
                    {customer.recent_invoices.map((invoice) => (
                      <InvoiceRow key={invoice.id} invoice={invoice} />
                    ))}
                  </ul>
                )}
              </section>
              {customer.invoice_count > 0 && <p className="text-base text-ink-soft">{IN_USE_MESSAGE}</p>}
            </>
          )}
        </div>
      </Dialog>

      <CustomerFormDialog
        open={editing}
        customer={customer}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false);
          setResult({ tone: "success", text: "Perubahan tersimpan." });
          detail.reload();
          onChanged();
        }}
      />

      <ConfirmDialog
        open={confirm === "archive"}
        title="Arsipkan customer ini?"
        confirmLabel="Ya, arsipkan"
        loading={busy}
        loadingLabel="Mengarsipkan…"
        onConfirm={() => setActive(false)}
        onDismiss={() => setConfirm(null)}
      >
        <p>Customer tidak muncul lagi saat membuat invoice, tapi invoice lamanya tetap ada.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm === "delete"}
        title="Hapus customer ini?"
        confirmLabel="Ya, hapus customer"
        variant="danger"
        loading={busy}
        loadingLabel="Menghapus…"
        onConfirm={remove}
        onDismiss={() => setConfirm(null)}
      >
        <p>Data customer dihapus permanen.</p>
      </ConfirmDialog>
    </>
  );
}
